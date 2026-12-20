import { readFile, writeFile, rename, mkdir, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  CapabilityRequestSchema,
  type Adapter,
  type AdapterManifest,
  type Artifact,
  type Broker,
  type BrokerEvent,
  type CapabilityRequest,
  type ExecuteResult,
  type MeasuredUsage,
  type PriceEvidence,
  type ProbeResult,
  type Receipt,
  type RoutingDecision,
  type RunOptions,
  type SkillSelection,
} from "@intentos/contracts";
import { ArtifactStore, type ArtifactMeta } from "./store";
import { Semaphore } from "./concurrency";
import { topologicalOrder } from "./graph";
import { planRequest, relevantManifests, type Plan, type RankedCandidate } from "./planner";
import { digestOf } from "./digest";
import { isRemote, type AdapterContext, type Lane, type RegisteredAdapter } from "./types";
import { defaultAdapters, type DefaultAdapterOptions } from "./adapters";
import { SkillRegistry } from "./skills/registry";

export interface BrokerOptions {
  dataDir: string;
  allowRemote: boolean;
  budgetInr: number;
  adapters?: (ctx: AdapterContext) => RegisteredAdapter[];
  defaults?: DefaultAdapterOptions;
  concurrency?: { model: number; tool: number };
  probeTtlMs?: number;
  skillsDir?: string;
}

export interface IntentBroker extends Broker {
  importArtifact(bytes: Uint8Array, meta: { mediaType: string; source: string; license: string; attribution: string | null }): Promise<Artifact>;
  invalidateProbes(adapterId?: string): void;
  reconcile(adapterId: string): Promise<void>;
  queueState(): { model: { running: number; queued: number }; tool: { running: number; queued: number } };
  spentInr(): number;
  skills: SkillRegistry;
}

interface CacheEntry {
  adapterId: string;
  artifactIds: string[];
  limitations: string[];
  at: string;
}

const CANCELLED = Symbol("cancelled");

export async function createBroker(options: BrokerOptions): Promise<IntentBroker> {
  const store = new ArtifactStore(options.dataDir);
  await store.init();
  const ctx: AdapterContext = { store };
  const registered = options.adapters ? options.adapters(ctx) : defaultAdapters(ctx, options.defaults ?? {});
  const ids = new Set<string>();
  for (const r of registered) {
    if (ids.has(r.adapter.manifest.id)) throw new Error(`duplicate adapter id ${r.adapter.manifest.id}`);
    ids.add(r.adapter.manifest.id);
  }
  const byId = new Map(registered.map((r) => [r.adapter.manifest.id, r]));
  const lanes: Record<Lane, Semaphore> = {
    model: new Semaphore(options.concurrency?.model ?? 1),
    tool: new Semaphore(options.concurrency?.tool ?? 2),
  };
  const probeTtl = options.probeTtlMs ?? 30_000;
  const probeCache = new Map<string, { at: number; result: ProbeResult }>();
  const cachePath = await store.owned("cache.json");
  const reconcilePath = await store.owned("reconcile.json");
  const cache: Record<string, CacheEntry> = await readJson(cachePath, {});
  const blocked: Record<string, string> = await readJson(reconcilePath, {});
  let spent = 0;
  const skills = await SkillRegistry.load(options.skillsDir ?? path.resolve(import.meta.dirname, "..", "skills"));

  async function probe(adapter: Adapter, signal: AbortSignal): Promise<ProbeResult> {
    const id = adapter.manifest.id;
    const hit = probeCache.get(id);
    if (hit && Date.now() - hit.at < probeTtl) return hit.result;
    let result: ProbeResult;
    try {
      result = await adapter.probe(signal);
    } catch (err) {
      result = { available: false, reason: `probe failed: ${(err as Error).message}`, recovery: null };
    }
    probeCache.set(id, { at: Date.now(), result });
    return result;
  }

  async function planAll(requests: CapabilityRequest[], signal: AbortSignal, outputMimes: Map<string, string>): Promise<Plan[]> {
    const manifests = registered.map((r) => r.adapter.manifest);
    const plans: Plan[] = [];
    for (const request of requests) {
      const relevant = relevantManifests(request, manifests);
      const probes: Record<string, ProbeResult> = {};
      const estimates: Record<string, PriceEvidence> = {};
      for (const m of relevant) {
        const adapter = byId.get(m.id)!.adapter;
        probes[m.id] = await probe(adapter, signal);
        if (probes[m.id]!.available) estimates[m.id] = await adapter.estimate(request).catch(() => ({ ...m.price, costClass: "unknown" as const, amountInr: null }));
      }
      const inputMimes: string[] = [];
      for (const id of request.inputArtifactIds) {
        const a = await store.get(id);
        if (a) inputMimes.push(a.mediaType);
      }
      for (const dep of request.dependsOn) {
        const mime = outputMimes.get(dep);
        if (mime) inputMimes.push(mime);
      }
      plans.push(
        planRequest({
          request,
          manifests,
          probes,
          estimates,
          inputMimes,
          allowRemote: options.allowRemote,
          budgetRemainingInr: Math.max(0, options.budgetInr - spent),
          blocked,
          platform: process.platform,
          now: new Date(),
        }),
      );
    }
    return plans;
  }

  function parse(requests: CapabilityRequest[]): CapabilityRequest[] {
    const parsed = requests.map((r) => CapabilityRequestSchema.parse(r));
    return topologicalOrder(parsed);
  }

  async function plan(requests: CapabilityRequest[]): Promise<RoutingDecision[]> {
    const ordered = parse(requests);
    const mimes = new Map(ordered.map((r) => [r.id, r.outputMime]));
    const plans = await planAll(ordered, new AbortController().signal, mimes);
    const byReq = new Map(plans.map((p) => [p.decision.requestId, p.decision]));
    return requests.map((r) => byReq.get(r.id)!);
  }

  function cacheKey(request: CapabilityRequest, m: AdapterManifest, inputs: Artifact[], consented: boolean): string {
    return digestOf({
      adapter: m.id,
      version: m.version,
      operation: request.operation,
      outputMime: request.outputMime,
      constraints: request.constraints,
      inputs: inputs.map((a) => a.digest).sort(),
      license: request.licenseRequirement,
      consent: consented,
    });
  }

  async function verifyArtifacts(result: Extract<ExecuteResult, { ok: true }>, request: CapabilityRequest): Promise<string[]> {
    const problems: string[] = [];
    if (result.artifacts.length === 0) problems.push("adapter returned no artifacts");
    if (!result.artifacts.some((a) => a.mediaType === request.outputMime)) problems.push(`no artifact has the requested type ${request.outputMime}`);
    for (const a of result.artifacts) {
      const stored = await store.bytes(a.id).catch((e: Error) => {
        problems.push(e.message);
        return null;
      });
      if (!stored) problems.push(`artifact ${a.id} is not in the store`);
    }
    return problems;
  }

  async function run(requests: CapabilityRequest[], opts: RunOptions): Promise<{ receipts: Receipt[]; artifacts: Artifact[] }> {
    const runId = randomUUID();
    const ordered = parse(requests);
    const emit = (e: BrokerEvent) => {
      try {
        opts.onEvent(e);
      } catch {
        /* listener errors never break a run */
      }
    };
    const at = () => new Date().toISOString();
    const mimes = new Map(ordered.map((r) => [r.id, r.outputMime]));
    const plans = await planAll(ordered, opts.signal, mimes);
    const planById = new Map(plans.map((p) => [p.decision.requestId, p]));
    for (const p of plans) emit({ kind: "planned", requestId: p.decision.requestId, decision: p.decision, at: at() });

    const outputs = new Map<string, Artifact[]>();
    const outcomes = new Map<string, Promise<Receipt>>();
    const allArtifacts = new Map<string, Artifact>();

    const execOne = async (request: CapabilityRequest): Promise<Receipt> => {
      const deps = await Promise.all(request.dependsOn.map((d) => outcomes.get(d)!));
      const plan = planById.get(request.id)!;
      const started = performance.now();
      const usage: MeasuredUsage = { wallMs: 0, modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null };
      const limitations: string[] = [];
      const leftDevice = new Set<string>();
      const finish = (outcome: Receipt["outcome"], artifacts: Artifact[], decision: RoutingDecision = plan.decision): Receipt => {
        usage.wallMs = Math.round(performance.now() - started);
        const receipt: Receipt = { runId, requestId: request.id, decision, outcome, artifacts: artifacts.map((a) => a.id), usage, leftDevice: [...leftDevice], limitations };
        for (const a of artifacts) allArtifacts.set(a.id, a);
        if (outcome === "ok") outputs.set(request.id, artifacts);
        emit({ kind: "finished", requestId: request.id, receipt, at: at() });
        return receipt;
      };
      if (opts.signal.aborted) {
        limitations.push("Run was cancelled before this step started.");
        return finish("cancelled", []);
      }
      const failedDep = deps.find((d) => d.outcome !== "ok");
      if (failedDep) {
        limitations.push(`Skipped because ${failedDep.requestId} did not finish (${failedDep.outcome}).`);
        return finish("skipped", []);
      }
      if (!plan.decision.chosen) {
        limitations.push(plan.decision.explanation);
        return finish("skipped", []);
      }
      const inputs: Artifact[] = [];
      for (const id of request.inputArtifactIds) {
        const a = await store.get(id);
        if (!a) {
          limitations.push(`Input ${id} is not in the project store.`);
          return finish("failed", []);
        }
        inputs.push(a);
      }
      for (const d of request.dependsOn) inputs.push(...(outputs.get(d) ?? []));

      const attempted: string[] = [];
      let chosen: string | null = null;
      for (const cand of plan.ranked) {
        const reg = byId.get(cand.adapterId)!;
        const m = reg.adapter.manifest;
        const consented = opts.consented.includes(m.id) || opts.consented.includes(`${request.id}:${m.id}`);
        if (cand.needsConsent && !consented) {
          emit({
            kind: "consent_needed",
            requestId: request.id,
            adapterId: m.id,
            leavesDevice: leavesDevice(request, cand),
            why: cand.consentWhy ?? "needs your approval",
            ceilingInr: cand.ceilingInr,
            at: at(),
          });
          limitations.push(`Waiting for your approval to use ${m.id}: ${cand.consentWhy}.`);
          continue;
        }
        if (blocked[m.id]) {
          limitations.push(`${m.id} has an unreconciled billable attempt and was not retried.`);
          continue;
        }
        const key = cacheKey(request, m, inputs, consented);
        const cached = cache[key];
        if (cached) {
          const arts = (await Promise.all(cached.artifactIds.map((id) => store.get(id)))).filter((a): a is Artifact => a !== null);
          if (arts.length === cached.artifactIds.length) {
            limitations.push(`Reused cached output of ${m.id} for an unchanged input digest.`, ...cached.limitations);
            chosen = m.id;
            return finish("ok", arts, { ...plan.decision, chosen });
          }
        }
        const reservation = cand.expectedChargeInr ?? cand.ceilingInr ?? 0;
        if (reservation > 0) {
          if (spent + reservation > options.budgetInr) {
            limitations.push(`${m.id} would exceed the remaining budget.`);
            continue;
          }
          spent += reservation;
        }
        const release = await lanes[reg.lane].acquire(opts.signal).catch(() => null);
        if (!release) {
          if (reservation > 0) spent -= reservation;
          limitations.push("Run was cancelled while queued.");
          return finish("cancelled", []);
        }
        attempted.push(m.id);
        emit({ kind: "started", requestId: request.id, adapterId: m.id, at: at() });
        const timeout = AbortSignal.timeout(m.timeoutMs);
        const signal = AbortSignal.any([opts.signal, timeout]);
        const onAbort = () => void reg.adapter.cancel(request.id).catch(() => undefined);
        signal.addEventListener("abort", onAbort, { once: true });
        let result: ExecuteResult | typeof CANCELLED;
        try {
          result = await reg.adapter.execute(request, inputs, signal);
        } catch (err) {
          result = opts.signal.aborted
            ? CANCELLED
            : {
                ok: false,
                error: timeout.aborted ? `timed out after ${m.timeoutMs} ms` : (err as Error).message,
                usage: { wallMs: 0, modelRequests: 0, remoteRequests: cand.remote ? 1 : 0, feeInr: null, tokensIn: null, tokensOut: null },
                retryable: true,
                ambiguousBilling: timeout.aborted && reservation > 0,
              };
        } finally {
          signal.removeEventListener("abort", onAbort);
          release();
        }
        if (result === CANCELLED || (opts.signal.aborted && !(result as ExecuteResult).ok)) {
          if (reservation > 0) limitations.push(`Cancelled ${m.id}; any charge is unconfirmed.`);
          limitations.push("Cancelled by the user.");
          return finish("cancelled", []);
        }
        accumulate(usage, result.usage);
        if (cand.remote && result.usage.remoteRequests > 0) for (const d of m.dataDestinations) leftDevice.add(d);
        if (reservation > 0) spent += (result.usage.feeInr ?? reservation) - reservation;
        let problems: string[] = [];
        if (result.ok) {
          problems = await verifyArtifacts(result, request);
          const v = await reg.adapter.validate(result, request).catch((e: Error) => ({ ok: false, problems: [e.message] }));
          if (!v.ok) problems.push(...v.problems);
          if (problems.length === 0) {
            limitations.push(...result.limitations);
            if (attempted.length > 1) limitations.push(`Recovered with ${m.id} after ${attempted.slice(0, -1).join(", ")} failed.`);
            cache[key] = { adapterId: m.id, artifactIds: result.artifacts.map((a) => a.id), limitations: result.limitations, at: at() };
            await writeJson(cachePath, cache);
            chosen = m.id;
            return finish("ok", result.artifacts, { ...plan.decision, chosen });
          }
          limitations.push(`${m.id} produced output that failed validation: ${problems.join("; ")}.`);
          continue;
        }
        limitations.push(`${m.id} failed: ${result.error}.`);
        if (result.ambiguousBilling) {
          blocked[m.id] = `${request.id} at ${at()}`;
          await writeJson(reconcilePath, blocked);
          limitations.push(`${m.id} may have charged for a timed-out call; it will not be retried until reconciled.`);
          break;
        }
        if (!result.retryable) break;
      }
      if (attempted.length === 0 && limitations.some((l) => l.startsWith("Waiting for your approval"))) return finish("skipped", []);
      return finish("failed", []);
    };

    for (const request of ordered) outcomes.set(request.id, execOne(request));
    const receiptsById = new Map<string, Receipt>();
    for (const [id, p] of outcomes) receiptsById.set(id, await p);
    return { receipts: requests.map((r) => receiptsById.get(r.id)!), artifacts: [...allArtifacts.values()] };
  }

  const broker: IntentBroker = {
    skills,
    adapters: () => registered.map((r) => r.adapter.manifest),
    async probeAll(signal) {
      const out: Record<string, ProbeResult> = {};
      for (const r of registered) out[r.adapter.manifest.id] = await probe(r.adapter, signal);
      return out;
    },
    plan,
    run,
    artifactBytes: (id) => store.bytes(id),
    selectSkills: (input): SkillSelection => skills.select(input),
    importArtifact: (bytes, meta) => {
      const full: ArtifactMeta = { ...meta, provenance: { adapterId: "user-import", operation: "import", inputDigest: "none" } };
      return store.put(bytes, full);
    },
    invalidateProbes(adapterId) {
      if (adapterId) probeCache.delete(adapterId);
      else probeCache.clear();
    },
    async reconcile(adapterId) {
      delete blocked[adapterId];
      await writeJson(reconcilePath, blocked);
    },
    queueState: () => ({
      model: { running: lanes.model.running, queued: lanes.model.queued },
      tool: { running: lanes.tool.running, queued: lanes.tool.queued },
    }),
    spentInr: () => spent,
    async dispose() {
      probeCache.clear();
      await Promise.all(registered.map((r) => r.adapter.dispose().catch(() => undefined)));
    },
  };
  return broker;
}

function leavesDevice(request: CapabilityRequest, cand: RankedCandidate): string[] {
  if (!cand.remote) return [];
  const brief = request.constraints.brief;
  return typeof brief === "string" ? [`approved brief (${brief.length} characters)`] : [`the ${request.operation} constraints only`];
}

function accumulate(total: MeasuredUsage, add: MeasuredUsage): void {
  total.modelRequests += add.modelRequests;
  total.remoteRequests += add.remoteRequests;
  total.feeInr = total.feeInr === null || add.feeInr === null ? null : total.feeInr + add.feeInr;
  if (add.tokensIn !== null) total.tokensIn = (total.tokensIn ?? 0) + add.tokensIn;
  if (add.tokensOut !== null) total.tokensOut = (total.tokensOut ?? 0) + add.tokensOut;
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  const text = await readFile(file, "utf8").catch(() => null);
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

const metadataWrites = new Semaphore(1);

async function writeJson(file: string, value: unknown): Promise<void> {
  // Serialize snapshots so a late write cannot overwrite newer cache entries.
  const release = await metadataWrites.acquire(new AbortController().signal);
  try {
    await replaceJson(file, value);
  } finally {
    release();
  }
}

async function replaceJson(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(value));
  try {
    for (let i = 0; ; i++) {
      try {
        await rename(tmp, file);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (process.platform !== "win32" || i >= 5 || (code !== "EBUSY" && code !== "EPERM")) throw error;
        await new Promise(resolve => setTimeout(resolve, 10 * 2 ** i));
      }
    }
  } catch (error) {
    await unlink(tmp).catch(() => undefined);
    throw error;
  }
}

export { isRemote };
export type { RankedCandidate };

