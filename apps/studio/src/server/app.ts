import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Writable } from "node:stream";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { z } from "zod";
import {
  PLAYTEST_FILE_FORMAT,
  goalMet,
  INITIAL_STATE,
  reduce,
  TaskEventSchema,
  type Broker,
  type CapabilityRequest,
  type Receipt,
  type SiteSpec,
} from "@intentos/contracts";
import { interpret } from "../intent/pipeline";
import { createOllamaClient, OLLAMA_BASE, probeOllama, type ChatClient, type OllamaStatus } from "../intent/ollama";
import { EDIT_WIRE_JSON_SCHEMA, EditWireSchema } from "../intent/wire";
import type { StatusResponse } from "../shared/api";
import { resolveCorrection } from "../shared/corrections";
import { buildDirections, factsFromBrief, goalFor, recipeName } from "../shared/directions";
import { applyOps, diffFields, isEditablePath, type EditOp } from "../shared/edit";
import { bannedFamilies, paletteViolations } from "../shared/palettes";
import { planAssetRequests, planFor, slideOutline } from "../shared/plan";
import { features, updatePairwise } from "../shared/preference";
import { HISTORY_CAP, type CheckResult, type EditSource, type ModelAttempt, type Project } from "../shared/project";
import { concepts } from "../../../../shared/translation";
import { decisions } from "../../../../shared/advisor";
import { scrollChoice } from "../shared/directions";
import { editContext, contextInspector, selectProjectSkills, type SkillSource } from "./context";
import { buildReceipt } from "./receipt";
import { readRecordedRun } from "./recorded";
import { applyAnswer, questionsFor } from "../shared/questions";
import { runChecks, verdict } from "./checks";
import { renderSiteHTML, runtimeScriptHash } from "./deps";
import { EventBus, runEmitter } from "./events";
import { buildPlanZip, buildZip, designMarkdown, nextTaskPrompt } from "./handoff";
import { installSecurity, newToken, sessionCookie } from "./security";
import { newProject, ProjectStore, StoreError } from "./store";
import { installVoice, type VoiceOptions } from "./voice";

export interface AppOptions {
  dataDir: string;
  port: number;
  uiDir?: string;
  token?: string;
  broker: Broker & { skills?: SkillSource };
  ollamaBase?: string;
  recordedDir?: string;
  probe?: () => Promise<OllamaStatus>;
  chatClient?: (onRequest: () => void) => ChatClient;
  interpretDeadlineMs?: number;
  voice?: VoiceOptions;
  logger?: boolean | { stream: Writable; level?: string };
}

export interface StudioApp {
  app: FastifyInstance;
  token: string;
  store: ProjectStore;
  bus: EventBus;
  counters: { modelRequests: number };
}

const ScalarSchema = z.union([z.string().max(800), z.number(), z.boolean(), z.null()]);
const EditBody = z.strictObject({
  baseVersion: z.number().int().nonnegative(),
  ops: z.array(z.strictObject({ path: z.string().max(64), value: ScalarSchema })).min(1).max(40),
  label: z.string().max(80),
  source: z.enum(["control", "content", "correction", "mix"]),
});
const InterpretBody = z.strictObject({ raw: z.string().max(20000), mode: z.enum(["auto", "manual"]).default("auto"), baseVersion: z.number().int().nonnegative().optional() });
const BriefEdit = z.strictObject({
  baseVersion: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(80).optional(),
  goal: z.string().trim().max(200).optional(),
  avoid: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
  mustHave: z.array(z.string().trim().min(1).max(160)).max(16).optional(),
});

const UserRecordBody = z.strictObject({
  request: z.string().max(2000),
  feedback: z.string().max(2000),
  change: z.string().max(2000),
  consent: z.boolean(),
  includeInExport: z.boolean(),
});

function sendError(reply: FastifyReply, e: unknown) {
  if (e instanceof StoreError) {
    const body: Record<string, unknown> = { error: e.message };
    if ((e as StoreError & { current?: Project }).current) body.project = (e as StoreError & { current?: Project }).current;
    return reply.code(e.status).send(body);
  }
  if (e instanceof z.ZodError) return reply.code(400).send({ error: "invalid request", issues: e.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) });
  return reply.code(500).send({ error: "something went wrong on this device; your work is saved" });
}

function idParam(req: FastifyRequest): string {
  return String((req.params as { id?: string }).id ?? "");
}

export async function createStudioApp(opts: AppOptions): Promise<StudioApp> {
  const token = opts.token ?? newToken();
  const store = new ProjectStore(opts.dataDir);
  await store.init();
  const bus = new EventBus();
  const counters = { modelRequests: 0 };
  const base = opts.ollamaBase ?? OLLAMA_BASE;
  const probe = opts.probe ?? (() => probeOllama(fetch, base));
  const chatClient = opts.chatClient ?? ((onRequest: () => void) => createOllamaClient({ onRequest, base }));
  // On Windows the first CUDA load can take longer than 90 seconds.
  const deadline = opts.interpretDeadlineMs ?? (process.platform === "win32" ? 240_000 : 90_000);
  const runs = new Map<string, AbortController>();
  const latestRun = new Map<string, string>();
  const idem = new Map<string, { at: number; code: number; body: unknown }>();
  let statusCache: { at: number; value: OllamaStatus } | null = null;

  const app = Fastify({ logger: typeof opts.logger === "object" ? { level: opts.logger.level ?? "info", stream: opts.logger.stream } : (opts.logger ?? false), bodyLimit: 64 * 1024, trustProxy: false });
  installSecurity(app, { port: opts.port, token, runtimeHash: runtimeScriptHash() });

  async function status(force = false): Promise<OllamaStatus> {
    if (!force && statusCache && Date.now() - statusCache.at < 10_000) return statusCache.value;
    const value = await probe();
    statusCache = { at: Date.now(), value };
    return value;
  }

  function withIdempotency(handler: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) {
    return async (req: FastifyRequest, reply: FastifyReply) => {
      const key = req.headers["idempotency-key"];
      const k = typeof key === "string" && key.length <= 80 ? `${req.method}:${req.url}:${key}` : null;
      const now = Date.now();
      for (const [kk, v] of idem) if (now - v.at > 10 * 60_000) idem.delete(kk);
      if (k && idem.has(k)) {
        const hit = idem.get(k)!;
        return reply.code(hit.code).header("idempotent-replay", "true").send(hit.body);
      }
      const body = await handler(req, reply);
      if (k) idem.set(k, { at: now, code: reply.statusCode, body });
      return body;
    };
  }

  function exportHtml(p: Project, courtSvg: string | null): string {
    return renderSiteHTML(p.spec!, { mode: "export", nonce: null, goal: p.goal, assets: { courtSvg } });
  }

  async function courtFromAssets(p: Project): Promise<string | null> {
    const a = p.assets.find((x) => x.artifact.mediaType === "image/svg+xml");
    if (!a) return null;
    const b = await store.readAsset(p.id, a.file);
    return b ? new TextDecoder().decode(b) : null;
  }

  function recheck(p: Project, courtSvg: string | null): Project {
    if (!p.spec) return p;
    p.checks = runChecks(p.spec, p.brief, p.goal, exportHtml(p, courtSvg), p.lastTest);
    if (["selected", "building", "checking", "ready", "needs-review"].includes(p.state)) p.state = verdict(p.checks);
    return p;
  }

  function assetRequests(p: Project): CapabilityRequest[] {
    if (p.plan) return planAssetRequests(p.plan.kind, `plan-${p.id.slice(0, 8)}`,p.brief?.raw);
    const spec = p.spec!;
    const reqs: CapabilityRequest[] = [];
    const base = { inputArtifactIds: [], acceptableSubstitutions: [], locality: "local_only" as const, licenseRequirement: "redistributable" as const, budgetInr: 0, dependsOn: [] };
    if (spec.domain === "tournament")
      reqs.push({ id: "court", operation: "image.court_svg", outputMime: "image/svg+xml", constraints: { ...spec.tokens.palette, orientation: "landscape", lines: "ink", title: "Badminton court lines", preferTransport: "mcp_stdio" }, ...base });
    if(spec.domain==="tournament") reqs.push({ id: "sound", operation: "audio.sfx_wav", outputMime: "audio/wav", constraints: { sound: spec.domain === "tournament" ? "shuttle_hit" : "whistle" }, ...base });
    return reqs;
  }

  async function ensureAssets(projectId: string, emit: ReturnType<typeof runEmitter>, signal: AbortSignal): Promise<Project> {
    const p = await store.get(projectId);
    const all = assetRequests(p);
    const kept = all.flatMap((r) => p.assets.filter((a) => a.key === JSON.stringify([r.operation, r.constraints])).map((a) => ({ operation: r.operation, file: a.file })));
    const reqs = all.filter((r) => !p.assets.some((a) => a.key === JSON.stringify([r.operation, r.constraints])));
    const noteKept = (cur: Project) => {
      if (!kept.length) return cur;
      const hits = (cur.ledger.cacheHits ?? []).filter((h) => !kept.some((k) => k.operation === h.operation && k.file === h.file));
      cur.ledger.cacheHits = [...hits, ...kept.map((k) => ({ ...k, at: new Date().toISOString() }))].slice(-20);
      return cur;
    };
    if (reqs.length === 0) return kept.length ? store.mutate(projectId, noteKept) : p;
    for (const r of reqs)
      if (r.operation === "slides.html" && p.plan && p.brief) {
        const outline = await opts.broker.importArtifact(new TextEncoder().encode(JSON.stringify(slideOutline(p.brief, p.plan))), { mediaType: "application/vnd.intentos.slide-outline+json", source: "intentos-studio plan", license: "user-owned", attribution: null });
        r.inputArtifactIds = [outline.id];
      }
    emit("build.assets", "started", `Making ${reqs.length} asset${reqs.length > 1 ? "s" : ""} on this device`, { requests: reqs.length });
    const receipts: Receipt[] = [];
    const saved: Project["assets"] = [];
    try {
      const res = await opts.broker.run(reqs, { signal, consented: [], onEvent: () => undefined });
      receipts.push(...res.receipts);
      for (const art of res.artifacts) {
        const bytes = await opts.broker.artifactBytes(art.id);
        if (!bytes) continue;
        const ext = art.mediaType === "image/svg+xml" ? "svg" : art.mediaType === "audio/wav" ? "wav" : art.mediaType === "text/html" ? "html" : "json";
        const file = await store.writeAsset(projectId, `${createHash("sha256").update(bytes).digest("hex").slice(0, 32)}.${ext}`, bytes);
        const req = reqs.find((r) => receipts.find((rc) => rc.requestId === r.id)?.artifacts.includes(art.id));
        saved.push({ key: JSON.stringify([req?.operation ?? art.provenance.operation, req?.constraints ?? {}]), file, artifact: art });
      }
      emit("build.assets", "ok", `${saved.length} asset${saved.length === 1 ? "" : "s"} ready`, { artifacts: saved.length, remoteRequests: receipts.reduce((s, r) => s + r.usage.remoteRequests, 0) });
    } catch (e) {
      emit("build.assets", "failed", `Assets could not be made: ${(e as Error).message.slice(0, 120)}. The site still works without them.`);
    }
    return store.mutate(projectId, (cur) => {
      noteKept(cur);
      for (const s of saved) {
        cur.assets = cur.assets.filter((a) => !(a.artifact.mediaType === s.artifact.mediaType && a.artifact.provenance.operation === s.artifact.provenance.operation));
        cur.assets.push(s);
      }
      cur.ledger.receipts = [...cur.ledger.receipts, ...receipts].slice(-50);
      for (const r of receipts) for (const d of r.leftDevice) if (!cur.ledger.leftDevice.includes(d)) cur.ledger.leftDevice.push(d);
      return cur;
    });
  }

  async function qualityChecks(p: Project, html: string, emit: ReturnType<typeof runEmitter>): Promise<CheckResult[]> {
    const out: CheckResult[] = [];
    const sel = p.directions.find((d) => d.direction.id === p.selectedId);
    const design = designMarkdown(p.spec!, recipeName(p.spec!.layout), sel?.direction.rationale ?? "");
    const base = { outputMime: "application/json", constraints: {}, acceptableSubstitutions: [], locality: "local_only" as const, licenseRequirement: "personal_use_ok" as const, budgetInr: 0, dependsOn: [] };
    emit("check", "started", "Linting design tokens and scanning the page for generic patterns");
    try {
      const md = await opts.broker.importArtifact(new TextEncoder().encode(design), { mediaType: "text/markdown", source: "intentos-studio export", license: "user-owned", attribution: null });
      const page = await opts.broker.importArtifact(new TextEncoder().encode(html), { mediaType: "text/html", source: "intentos-studio export", license: "user-owned", attribution: null });
      const res = await opts.broker.run(
        [
          { id: "lint", operation: "design.lint_tokens", inputArtifactIds: [md.id], ...base },
          { id: "slop", operation: "design.detect_slop", inputArtifactIds: [page.id], ...base },
        ],
        { signal: AbortSignal.timeout(60_000), consented: [], onEvent: () => undefined },
      );
      const read = async (reqId: string) => {
        const rc = res.receipts.find((r) => r.requestId === reqId);
        const art = res.artifacts.find((a) => rc?.artifacts.includes(a.id) && a.mediaType === "application/json");
        const bytes = art ? await opts.broker.artifactBytes(art.id) : null;
        return { rc, json: bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>) : null };
      };
      const lint = await read("lint");
      if (lint.json) {
        const r = lint.json as { tool?: string; status?: string; summary?: { errors: number; warnings: number }; findings?: { severity: string; message: string; path?: string }[] };
        out.push({ id: "design-lint", label: "DESIGN.md passes the design.md linter", status: r.status === "pass" ? "pass" : "fail", detail: `${r.tool ?? "linter"}: ${r.summary?.errors ?? 0} errors, ${r.summary?.warnings ?? 0} warnings${r.findings?.length ? `. First: ${r.findings[0]!.message}` : ""}`.slice(0, 300), source: lint.rc?.decision.chosen ?? "design.lint_tokens" });
      } else out.push({ id: "design-lint", label: "DESIGN.md passes the design.md linter", status: "unchecked", detail: `Linter did not run: ${lint.rc?.limitations.join("; ") || lint.rc?.decision.explanation || "no result"}`.slice(0, 300), source: "design.lint_tokens" });
      const slop = await read("slop");
      if (slop.json) {
        const r = slop.json as { detector?: string; status?: string; total?: number; top?: { name: string; line: number; description: string }[] };
        out.push({ id: "slop-detector", label: "No generic AI design patterns found", status: r.status === "clean" ? "pass" : "fail", detail: r.status === "clean" ? `${r.detector ?? "detector"}: clean` : `${r.detector ?? "detector"}: ${r.total} finding${r.total === 1 ? "" : "s"}. ${(r.top ?? []).slice(0, 3).map((f) => `${f.name} (line ${f.line})`).join("; ")}. Not fixed automatically; review and choose.`.slice(0, 400), source: slop.rc?.decision.chosen ?? "design.detect_slop" });
      } else out.push({ id: "slop-detector", label: "No generic AI design patterns found", status: "unchecked", detail: `Detector did not run: ${slop.rc?.limitations.join("; ") || slop.rc?.decision.explanation || "no result"}`.slice(0, 300), source: "design.detect_slop" });
      emit("check", "ok", "Design lint and pattern scan finished", { lint: lint.json ? 1 : 0, slop: slop.json ? 1 : 0 });
    } catch (e) {
      emit("check", "failed", `Design tools could not run: ${(e as Error).message.slice(0, 120)}`);
      out.push({ id: "design-lint", label: "DESIGN.md passes the design.md linter", status: "unchecked", detail: "The linter could not run", source: "design.lint_tokens" });
      out.push({ id: "slop-detector", label: "No generic AI design patterns found", status: "unchecked", detail: "The detector could not run", source: "design.detect_slop" });
    }
    return out;
  }

  function setDirections(p: Project): Project {
    if (!p.brief) return p;
    p.name = p.brief.title;
    const purpose=p.questions.find(q=>q.id==="purpose")?.answer;
    if(purpose==="3"||purpose==="skip"){
      p.brief.goal=purpose==="3"?"Prepare itemised bills":"Clarify the shop workflow";
      p.brief.mustHave=[]; p.brief.acceptance=[];
      p.plan=planFor(p.brief,purpose==="3"?"billing":"app");
      p.directions=[]; p.assets=[]; p.state="needs-review";return p;
    }
    if(purpose==="1"||purpose==="2"){
      p.brief.acceptance=p.brief.acceptance.filter(x=>!x.includes("shortlist"));
      p.brief.goal=purpose==="1"?"Track deliveries, stock and sales":"Track credit and repayments";
      p.brief.mustHave=p.brief.mustHave.filter(m=>!m.text.toLowerCase().includes("shortlist"));
      p.plan=planFor(p.brief,purpose==="1"?"inventory":"ledger");
      p.directions=[]; p.assets=[]; p.state="needs-review"; return p;
    }
    if(purpose==="0"){
      p.brief.goal="Browse products and shortlist favourites";
      p.brief.domain="shop";p.brief.outsideRenderer=false;
    }
    if (p.brief.outsideRenderer) {
      const kind = /a (\w+) is outside/i.exec(p.brief.assumptions.join(" "))?.[1] ?? "other";
      p.plan = planFor(p.brief, kind);
      p.directions = [];
      p.questions = p.questions.filter(q=>["scroll","creative","lighting"].includes(q.id));
      return p;
    }
    p.plan = null;
    const facts = factsFromBrief(p.brief);
    p.directions = buildDirections(p.brief, facts, `site-${p.id.slice(0, 8)}`);
    p.goal = goalFor(p.brief);
    return p;
  }

  function receiptFor(p: Project, sanitized: boolean) {
    return buildReceipt(p, sanitized);
  }

  app.setErrorHandler((err, _req, reply) => {
    if ((err as { statusCode?: number }).statusCode === 413) return reply.code(413).send({ error: "request too large" });
    if ((err as { statusCode?: number }).statusCode === 415) return reply.code(415).send({ error: "unsupported content type" });
    if ((err as { statusCode?: number }).statusCode === 400) return reply.code(400).send({ error: "bad request" });
    return sendError(reply, err);
  });

  const uiDir = opts.uiDir;
  const indexFile = uiDir ? join(uiDir, "index.html") : null;
  app.get("/", async (_req, reply) => {
    reply.header("set-cookie", sessionCookie(token)).header("cache-control", "no-store");
    if (indexFile && existsSync(indexFile)) return reply.type("text/html; charset=utf-8").send(readFileSync(indexFile));
    return reply.type("text/plain; charset=utf-8").send("The studio UI is not built yet. Run: npm run build -w apps/studio");
  });
  if (uiDir && existsSync(uiDir)) await app.register(fastifyStatic, { root: uiDir, prefix: "/", index: false, wildcard: true, dotfiles: "deny" });

  app.get("/api/status", async (): Promise<StatusResponse> => {
    const s = await status();
    return {
      ollama: { reachable: s.reachable, version: s.version, chosen: s.chosen, alternatives: s.alternatives, installed: s.models.map((m) => m.name), digest: s.digest, error: s.error, install: "ollama pull qwen3.5:4b" },
      mode: s.chosen ? "qwen" : "manual",
      modelRequestsSinceLaunch: counters.modelRequests,
      voice: { configured: !!opts.voice?.url, destination: opts.voice ? new URL(opts.voice.url).host : "" },
    };
  });

  app.get("/api/events", async (req, reply) => {
    const projectId = String((req.query as { projectId?: string }).projectId ?? "");
    reply.raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-content-type-options": "nosniff" });
    reply.raw.write("retry: 2000\n\n");
    const off = bus.on((e) => {
      if (!projectId || e.projectId === projectId) reply.raw.write(`event: run\ndata: ${JSON.stringify(e)}\n\n`);
    });
    const ping = setInterval(() => reply.raw.write(": ping\n\n"), 15_000);
    req.raw.on("close", () => {
      off();
      clearInterval(ping);
    });
    return reply;
  });

  app.get("/api/projects", async () => store.scan());
  app.post("/api/projects/:id/recover", async (req, reply) => {
    try {
      return { project: await store.recover(idParam(req)) };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.get("/api/projects/:id/context", async (req, reply) => {
    try {
      const p = await store.get(idParam(req));
      return { context: await contextInspector(p, opts.broker, opts.broker.skills ?? null, bus.history(p.id)) };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.put("/api/projects/:id/user-record", { bodyLimit: 16 * 1024 }, async (req, reply) => {
    try {
      const body = UserRecordBody.parse(req.body);
      const empty = !body.request.trim() && !body.feedback.trim() && !body.change.trim();
      if (!empty && !body.consent) throw new StoreError("Tick the consent box first. Only write down what this person agreed to share.", 422);
      if (body.includeInExport && !body.consent) throw new StoreError("Their consent is needed before the record can go into an export.", 422);
      return {
        project: await store.mutate(idParam(req), (p) => {
          p.userRecord = empty && !body.consent ? null : { ...body, updatedAt: new Date().toISOString() };
          return p;
        }),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.delete("/api/projects/:id/user-record", async (req, reply) => {
    try {
      return {
        project: await store.mutate(idParam(req), (p) => {
          p.userRecord = null;
          return p;
        }),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.get("/api/recorded-run", async (_req, reply) => {
    const r = opts.recordedDir ? await readRecordedRun(opts.recordedDir) : null;
    if (!r) return reply.code(404).send({ error: "No recorded run on this device yet. Make one with: npm run record-example -w apps/studio" });
    return { recorded: r };
  });
  app.post("/api/projects", { bodyLimit: 24 * 1024 }, withIdempotency(async (req, reply) => {
    const body = z.strictObject({ raw: z.string().max(20000).default("") }).parse(req.body ?? {});
    const p = await store.create(newProject(body.raw));
    reply.code(201);
    return { project: p };
  }));
  app.get("/api/projects/:id", async (req, reply) => {
    try {
      return { project: await store.get(idParam(req)) };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.delete("/api/projects/:id", async (req, reply) => {
    try {
      await store.remove(idParam(req));
      return { deleted: true };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.put("/api/projects/:id/raw", { bodyLimit: 24 * 1024 }, async (req, reply) => {
    try {
      const body = z.strictObject({ raw: z.string().max(20000) }).parse(req.body);
      const p = await store.mutate(idParam(req), (p) => {
        p.raw = body.raw;
        if (p.state === "interpreting") p.lastError = null;
        return p;
      });
      return { project: p };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/interpret", { bodyLimit: 24 * 1024 }, withIdempotency(async (req, reply) => {
    const id = idParam(req);
    let body: z.infer<typeof InterpretBody>;
    try {
      body = InterpretBody.parse(req.body);
    } catch (e) {
      return sendError(reply, e);
    }
    if (!body.raw.trim()) return reply.code(400).send({ error: "Write what you want to make first." });
    const runId = randomUUID();
    const requestId = typeof req.headers["idempotency-key"] === "string" ? String(req.headers["idempotency-key"]) : randomUUID();
    let started: Project;
    try {
      started = await store.mutate(id, (p) => {
        p.raw = body.raw;
        p.state = "interpreting";
        p.lastError = null;
        return p;
      }, body.baseVersion);
    } catch (e) {
      return sendError(reply, e);
    }
    const controller = new AbortController();
    runs.set(runId, controller);
    latestRun.set(id, runId);
    const emit = runEmitter(bus, { requestId, runId, projectId: id });
    emit("interpret.start", "started", "Reading your request", { chars: body.raw.length });
    const inputVersion = started.version;
    void (async () => {
      let requests = 0;
      const onRequest = () => {
        requests++;
        counters.modelRequests++;
      };
      const s = body.mode === "manual" ? null : await status();
      const model = s?.chosen ?? null;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(deadline)]);
      let result: Awaited<ReturnType<typeof interpret>> | null = null;
      let attempts: ModelAttempt[] = [];
      let failure: string | null = null;
      let cancelled = false;
      if (model) emit("interpret.model", "started", `Asking ${model} on this device`, {});
      else emit("interpret.manual", "started", body.mode === "manual" ? "Manual mode: reading your words with rules" : "No local model found. Reading your words with rules", {});
      try {
        result = await interpret(body.raw, {
          id: `brief-${id.slice(0, 8)}`,
          revision: (started.brief?.revision ?? -1) + 1,
          client: model ? chatClient(onRequest) : null,
          model,
          digest: s?.digest ?? null,
          signal,
          onAttempt: (a) =>
            emit(a.purpose === "brief" ? "interpret.model" : "interpret.repair", a.ok ? "ok" : "failed", a.ok ? "The model's answer passed validation" : `Rejected: ${a.error ?? "unknown"}`, {
              attempt: a.n,
              wallMs: a.wallMs,
              prompt_eval_count: a.prompt_eval_count ?? -1,
              eval_count: a.eval_count ?? -1,
            }),
        });
        attempts = result.attempts;
      } catch (e) {
        attempts = (e as { attempts?: ModelAttempt[] }).attempts ?? [];
        if (controller.signal.aborted) cancelled = true;
        else if ((e as { aborted?: boolean }).aborted) {
          emit("interpret.manual", "started", `The model took longer than ${Math.round(deadline / 1000)} s. Reading your words with rules instead`);
          result = await interpret(body.raw, { id: `brief-${id.slice(0, 8)}`, revision: (started.brief?.revision ?? -1) + 1, client: null, model: null, digest: null, signal: controller.signal });
          result.notes.unshift(`The local model did not answer within ${Math.round(deadline / 1000)} s.`);
        } else failure = (e as Error).message.slice(0, 200);
      } finally {
        runs.delete(runId);
      }
      if (controller.signal.aborted && result) {
        cancelled = true;
        result = null;
      }
      try {
        let stale = false;
        const newer = latestRun.get(id) !== runId;
        if (!newer) latestRun.delete(id);
        await store.mutate(id, (p) => {
          p.ledger.modelRequests += requests;
          p.ledger.attempts = [...p.ledger.attempts, ...attempts].slice(-40);
          if (newer || p.state !== "interpreting" || (p.version !== inputVersion && p.raw !== body.raw)) {
            stale = true;
            if (p.state === "interpreting" && !newer) p.state = p.brief ? (p.spec ? verdict(p.checks) : "choices") : "draft";
            return p;
          }
          if (cancelled || failure || !result) {
            p.state = p.brief ? (p.spec ? verdict(p.checks) : "choices") : "draft";
            p.lastError = cancelled ? "Stopped. Your text is kept." : `Could not read that: ${failure}. Your text is kept.`;
            return p;
          }
          p.brief = result.brief;
          p.briefNotes = result.notes;
          p.briefLocks = [];
          p.reviews=[];
          p.questions = questionsFor(result.brief,p.assistance);
          p.selectedId = null;
          p.spec = null;
          p.verified = null;
          p.assets = [];
          p.history = { past: [], future: [] };
          p.lastTest = null;
          p.checks = [];
          setDirections(p);
          p.state = p.plan ? "building" : "choices";
          return p;
        });
        if (stale) emit("interpret.done", "stale", "Ignored a late answer: you changed something while it was being read");
        else if (cancelled) emit("interpret.done", "cancelled", "Stopped");
        else if (failure || !result) emit("interpret.done", "failed", failure ?? "failed");
        else {
          emit("interpret.done", "ok", result.brief.origin === "qwen" ? "Read by the local model" : "Read with rules (manual mode)", { modelRequests: requests });
          const p = await store.get(id);
          if (p.plan) {
            await ensureAssets(id, emit, new AbortController().signal);
            await store.mutate(id, (q) => {
              q.state = ["inventory","ledger","app"].includes(q.plan?.kind??"")?"needs-review":"ready";
              return q;
            });
          } else emit("directions", "ok", `${p.directions.length} directions ready`, { directions: p.directions.length });
        }
      } catch {
        await store.mutate(id,p=>{
          if(p.state==="interpreting"&&p.version===inputVersion){
            p.state="draft";p.lastError="Could not save the result. Please retry.";
          }
          return p;
        }).catch(()=>undefined);
        emit("interpret.done", "failed", "Could not save the result");
      }
    })();
    reply.code(202);
    return { runId, requestId };
  }));

  app.post("/api/runs/:runId/cancel", async (req) => {
    const c = runs.get(String((req.params as { runId: string }).runId));
    if (c) c.abort();
    return { cancelled: !!c };
  });

  app.put("/api/projects/:id/brief", { bodyLimit: 16 * 1024 }, async (req, reply) => {
    try {
      const body = BriefEdit.parse(req.body);
      const p = await store.mutate(idParam(req), (p) => {
        if (!p.brief) throw new StoreError("no brief yet", 409);
        const b = structuredClone(p.brief);
        const locks = new Set(p.briefLocks);
        if (body.title !== undefined) {
          b.title = body.title;
          locks.add("title");
        }
        if (body.goal !== undefined) {
          b.goal = body.goal;
          locks.add("goal");
        }
        if (body.avoid) {
          b.avoid = body.avoid.map((t) => {
            const prior = b.avoid.find((a) => a.text.toLowerCase() === t.toLowerCase());
            return prior ?? { text: t, evidence: "You typed it in the rules line", confidence: "stated" as const, scope: /^no (red|orange|yellow|green|teal|blue|purple|pink)$/i.test(t) ? ("design" as const) : ("content" as const) };
          });
          locks.add("avoid");
        }
        if (body.mustHave) {
          b.mustHave = body.mustHave.map((t) => b.mustHave.find((m) => m.text === t) ?? { text: t, evidence: "You typed it in the rules line", confidence: "stated" as const, scope: "content" as const });
          locks.add("mustHave");
        }
        b.origin = "user";
        b.revision += 1;
        p.brief = b;
        p.briefLocks = [...locks];
        const keepSpec = p.spec;
        setDirections(p);
        if (keepSpec && p.selectedId) {
          const fams = bannedFamilies(b.avoid.map((a) => a.text));
          if (paletteViolations(keepSpec.tokens.palette, fams).length) {
            p.spec = null;
            p.selectedId = null;
            p.state = "choices";
            p.lastError = "Your chosen design broke a new rule, so here are fresh directions.";
          } else {
            const ops: EditOp[] = [];
            if (body.title !== undefined) ops.push({ path: "title", value: b.title });
            if (ops.length) {
              const r = applyOps(keepSpec, ops);
              if (r.ok) {
                p.spec = { ...r.spec, revision: keepSpec.revision + 1 };
                p.history.past.push({ id: randomUUID(), at: new Date().toISOString(), label: "Title from brief", source: "content", changes: r.changes });
              }
            }
          }
        } else p.state = "choices";
        return p;
      }, body.baseVersion);
      return { project: p.spec ? await store.mutate(p.id, async (q) => recheck(q, await courtFromAssets(q))) : p };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/review",async(req)=>{
    const body=z.discriminatedUnion("kind",[
      z.strictObject({kind:z.literal("mode"),value:z.enum(["guided","technical","collaborative","auto"]),version:z.number().int()}),
      z.strictObject({kind:z.literal("concept"),term:z.string().max(80),value:z.enum(["accept","dismiss"]),version:z.number().int()})
    ]).parse(req.body);
    return {project:await store.mutate(idParam(req),p=>{
      if(!p.brief)throw new StoreError("No brief",409);
      if(body.kind==="mode"){
        p.assistance=body.value==="auto"?undefined:body.value;
        const answered=p.questions.filter(q=>q.answer);
        p.questions=[...answered,...questionsFor(p.brief,p.assistance).filter(q=>!answered.some(x=>x.id===q.id))];
      }else{
        if(!concepts(p.brief).some(c=>c.term===body.term&&c.decision==="pending"))throw new StoreError("Unknown proposal",400);
        p.reviews=[...(p.reviews??[]).filter(r=>r.term!==body.term),{term:body.term,decision:body.value}];
      }
      return p;
    },body.version)};
  });

  app.post("/api/projects/:id/answer", async (req, reply) => {
    try {
      const body = z.strictObject({ questionId: z.string().max(20), optionId: z.string().max(20).nullable() }).parse(req.body);
      const p = await store.mutate(idParam(req), (p) => {
        const q = p.questions.find((x) => x.id === body.questionId);
        if (!q || !p.brief) throw new StoreError("unknown question", 404);
        if(q.id==="purpose"&&p.spec)throw new StoreError("Start a new project to change the shop workflow after building.",409);
        const opt = body.optionId ?? q.defaultId;
        if (!q.options.some((o) => o.id === opt)) throw new StoreError("unknown option", 400);
        q.answer = opt;
        q.answeredBy = body.optionId ? "user" : "default";
        p.brief = applyAnswer(p.brief, q, opt, q.answeredBy);
        if(["purpose","scroll","lighting","creative"].includes(q.id)){
          const next=questionsFor(p.brief,p.assistance).find(n=>!p.questions.some(prev=>prev.id===n.id));
          if(next&&["purpose","scroll","lighting"].includes(next.id))p.questions.push(next);
        }
        if(q.id==="scroll"&&p.spec){
          p.spec.scroll=scrollChoice(p.brief);
          for(const d of p.directions)d.spec.scroll=p.spec.scroll;
          p.spec.revision++;p.verified=null;p.lastTest=null;
          recheck(p,null);
        }
        if (!p.spec) {
          setDirections(p);
          if(!p.plan)p.state="choices";
        }
        return p;
      });
      return { project: p };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  async function finishBuild(id: string, emit: ReturnType<typeof runEmitter>) {
    await store.mutate(id, (p) => {
      p.state = "building";
      return p;
    });
    await ensureAssets(id, emit, new AbortController().signal);
    await store.mutate(id, (p) => {
      p.state = "checking";
      return p;
    });
    emit("check", "started", "Checking the site");
    const done = await store.mutate(id, async (p) => {
      p.state = "checking";
      recheck(p, await courtFromAssets(p));
      p.state = verdict(p.checks);
      if (p.state === "ready" && p.spec) p.verified = structuredClone(p.spec);
      return p;
    });
    const fails = done.checks.filter((c) => c.status === "fail").length;
    emit("check", fails ? "failed" : "ok", fails ? `${fails} check${fails > 1 ? "s" : ""} need attention` : "All automatic checks passed", { pass: done.checks.filter((c) => c.status === "pass").length, fail: fails, unchecked: done.checks.filter((c) => c.status === "unchecked").length });
    return done;
  }

  app.post("/api/projects/:id/select", withIdempotency(async (req, reply) => {
    try {
      const body = z.strictObject({ directionId: z.string().max(48), baseVersion: z.number().int().nonnegative().optional() }).parse(req.body);
      const id = idParam(req);
      await store.mutate(id, (p) => {
        if(p.questions.some(q=>q.id==="purpose"&&!q.answer))throw new StoreError("Choose the shop's main task first.",409);
        const chosen = p.directions.find((d) => d.direction.id === body.directionId);
        if (!chosen) throw new StoreError("unknown direction", 404);
        const prev = p.spec;
        for (const other of p.directions) if (other !== chosen) p.preference = updatePairwise(p.preference, features(chosen.spec), features(other.spec));
        const spec: SiteSpec = structuredClone(chosen.spec);
        if (prev) {
          spec.revision = prev.revision + 1;
          p.history.past.push({ id: randomUUID(), at: new Date().toISOString(), label: `Switched to ${chosen.direction.name}`, source: "select", changes: diffFields(prev, spec).slice(0, 200) });
          p.history.future = [];
        }
        p.spec = spec;
        p.selectedId = chosen.direction.id;
        p.state = "selected";
        return p;
      }, body.baseVersion);
      const emit = runEmitter(bus, { requestId: randomUUID(), runId: randomUUID(), projectId: id });
      return { project: await finishBuild(id, emit) };
    } catch (e) {
      return sendError(reply, e);
    }
  }));

  async function edit(id: string, ops: EditOp[], label: string, source: EditSource, baseVersion?: number, attempts: ModelAttempt[] = [], requests = 0) {
    const fresh = await store.get(id);
    const court = await courtFromAssets(fresh);
    return store.mutate(id, (p) => {
      p.ledger.modelRequests += requests;
      p.ledger.attempts = [...p.ledger.attempts, ...attempts].slice(-40);
      if (!p.spec) throw new StoreError("choose a direction first", 409);
      for (const op of ops) if (!isEditablePath(op.path)) throw new StoreError(`field ${op.path} cannot be edited`, 400);
      const r = applyOps(p.spec, ops);
      if (!r.ok) throw new StoreError(r.reason, 422);
      const fams = bannedFamilies(p.brief?.avoid.map((a) => a.text) ?? []);
      const v = paletteViolations(r.spec.tokens.palette, fams);
      if (v.length && paletteViolations(p.spec.tokens.palette, fams).length === 0) throw new StoreError(`That colour is in the ${v[0]!.family} range you asked to avoid. Remove "No ${v[0]!.family}" from the rules first if you changed your mind.`, 422);
      if (r.changes.length === 0) return p;
      p.spec = { ...r.spec, revision: p.spec.revision + 1 };
      if (source === "undo" || source === "redo") return p;
      p.history.past.push({ id: randomUUID(), at: new Date().toISOString(), label: label.slice(0, 80), source, changes: r.changes });
      if (p.history.past.length > HISTORY_CAP) p.history.past.splice(0, p.history.past.length - HISTORY_CAP);
      p.history.future = [];
      if (p.state === "selected" || p.state === "ready" || p.state === "needs-review") recheck(p, court);
      return p;
    }, baseVersion);
  }

  app.patch("/api/projects/:id/spec", { bodyLimit: 32 * 1024 }, async (req, reply) => {
    try {
      const body = EditBody.parse(req.body);
      return { project: await edit(idParam(req), body.ops, body.label, body.source, body.baseVersion) };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/undo", async (req, reply) => {
    try {
      const which = z.strictObject({ baseVersion: z.number().int().nonnegative().optional() }).parse(req.body ?? {});
      const id = idParam(req);
      const court = await courtFromAssets(await store.get(id));
      return {
        project: await store.mutate(id, (p) => {
          const e = p.history.past.pop();
          if (!e || !p.spec) throw new StoreError("nothing to undo", 409);
          const r = applyOps(p.spec, e.changes.map((c) => ({ path: c.path, value: c.before })).filter((o) => isEditablePath(o.path) || o.path === "layout"));
          if (!r.ok) throw new StoreError(r.reason, 422);
          p.spec = { ...r.spec, revision: p.spec.revision + 1 };
          p.history.future.push(e);
          return recheck(p, court);
        }, which.baseVersion),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/redo", async (req, reply) => {
    try {
      const which = z.strictObject({ baseVersion: z.number().int().nonnegative().optional() }).parse(req.body ?? {});
      const id = idParam(req);
      const court = await courtFromAssets(await store.get(id));
      return {
        project: await store.mutate(id, (p) => {
          const e = p.history.future.pop();
          if (!e || !p.spec) throw new StoreError("nothing to redo", 409);
          const r = applyOps(p.spec, e.changes.map((c) => ({ path: c.path, value: c.after })));
          if (!r.ok) throw new StoreError(r.reason, 422);
          p.spec = { ...r.spec, revision: p.spec.revision + 1 };
          p.history.past.push(e);
          return recheck(p, court);
        }, which.baseVersion),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/correct", { bodyLimit: 4 * 1024 }, async (req, reply) => {
    try {
      const body = z.strictObject({ text: z.string().max(300), baseVersion: z.number().int().nonnegative().optional() }).parse(req.body);
      const p = await store.get(idParam(req));
      if (!p.spec) throw new StoreError("choose a direction first", 409);
      const r = resolveCorrection(body.text, p.spec, p.history.past);
      if (r.kind === "apply") return { resolution: r, project: await edit(p.id, r.ops, r.label, r.source, body.baseVersion) };
      return { resolution: r, project: p };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/mix", async (req, reply) => {
    try {
      const body = z.strictObject({ layoutFrom: z.string().max(48), typeFrom: z.string().max(48), paletteFrom: z.string().max(48), baseVersion: z.number().int().nonnegative().optional() }).parse(req.body);
      const id = idParam(req);
      const p = await store.get(id);
      const find = (d: string) => {
        const c = p.directions.find((x) => x.direction.id === d);
        if (!c) throw new StoreError("unknown direction", 404);
        return c;
      };
      const L = find(body.layoutFrom).spec;
      const T = find(body.typeFrom).spec;
      const P = find(body.paletteFrom).spec;
      if (!p.spec) {
        await store.mutate(id, (q) => {
          q.spec = structuredClone(L);
          q.selectedId = body.layoutFrom;
          q.state = "selected";
          return q;
        });
      }
      const ops: EditOp[] = [
        { path: "layout", value: L.layout },
        { path: "tokens.density", value: L.tokens.density },
        { path: "tokens.radiusPx", value: L.tokens.radiusPx },
        { path: "tokens.motion", value: L.tokens.motion },
        { path: "tokens.imagery", value: L.tokens.imagery },
        { path: "primaryAction.placement", value: L.primaryAction.placement },
        { path: "tokens.typePair", value: T.tokens.typePair },
        { path: "tokens.typeScale", value: T.tokens.typeScale },
        { path: "tokens.baseSizePx", value: T.tokens.baseSizePx },
        ...(Object.keys(P.tokens.palette) as (keyof SiteSpec["tokens"]["palette"])[]).map((k) => ({ path: `tokens.palette.${k}`, value: P.tokens.palette[k] })),
      ];
      const name = (d: string) => find(d).direction.name;
      const out = await edit(id, ops, `Mix: layout of ${name(body.layoutFrom)}, type of ${name(body.typeFrom)}, colours of ${name(body.paletteFrom)}`, "mix");
      await store.mutate(id, (q) => {
        for (const other of q.directions) {
          if (other.direction.id !== body.layoutFrom) q.preference = updatePairwise(q.preference, features(L), features(other.spec), ["layout", "density", "motion"]);
          if (other.direction.id !== body.typeFrom) q.preference = updatePairwise(q.preference, features(T), features(other.spec), ["type"]);
          if (other.direction.id !== body.paletteFrom) q.preference = updatePairwise(q.preference, features(P), features(other.spec), ["contrast"]);
        }
        return q;
      });
      void out;
      const emit = runEmitter(bus, { requestId: randomUUID(), runId: randomUUID(), projectId: id });
      return { project: await finishBuild(id, emit) };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/snapshots", async (req, reply) => {
    try {
      const body = z.strictObject({ name: z.string().trim().min(1).max(60) }).parse(req.body);
      return {
        project: await store.mutate(idParam(req), (p) => {
          if (!p.spec) throw new StoreError("nothing to save yet", 409);
          p.snapshots.push({ id: randomUUID(), name: body.name, at: new Date().toISOString(), spec: structuredClone(p.spec) });
          if (p.snapshots.length > 30) p.snapshots.shift();
          return p;
        }),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.post("/api/projects/:id/snapshots/:sid/restore", async (req, reply) => {
    try {
      const sid = String((req.params as { sid: string }).sid);
      const id = idParam(req);
      const court = await courtFromAssets(await store.get(id));
      return {
        project: await store.mutate(id, (p) => {
          const s = p.snapshots.find((x) => x.id === sid);
          if (!s || !p.spec) throw new StoreError("unknown snapshot", 404);
          const next = { ...structuredClone(s.spec), revision: p.spec.revision + 1 };
          p.history.past.push({ id: randomUUID(), at: new Date().toISOString(), label: `Restored "${s.name}"`, source: "restore", changes: diffFields(p.spec, next) });
          p.history.future = [];
          p.spec = next;
          return recheck(p, court);
        }),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });
  app.delete("/api/projects/:id/snapshots/:sid", async (req, reply) => {
    try {
      const sid = String((req.params as { sid: string }).sid);
      return {
        project: await store.mutate(idParam(req), (p) => {
          p.snapshots = p.snapshots.filter((s) => s.id !== sid);
          return p;
        }),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/test", { bodyLimit: 64 * 1024 }, async (req, reply) => {
    try {
      const body = z.strictObject({ revision: z.number().int().nonnegative(), events: z.array(z.unknown()).max(200) }).parse(req.body);
      const id = idParam(req);
      const court = await courtFromAssets(await store.get(id));
      return {
        project: await store.mutate(id, (p) => {
          if (!p.spec || !p.goal) throw new StoreError("nothing to test yet", 409);
          const events = body.events.map((e) => TaskEventSchema.safeParse(e)).filter((r) => r.success).map((r) => r.data!);
          let state = INITIAL_STATE;
          let rejected = 0;
          for (const e of events) {
            if (e.type !== "action") continue;
            const r = reduce(p.spec, state, { type: e.action, targetId: e.targetId });
            if (r.ok) state = r.state;
            else rejected++;
          }
          const reducerOk = goalMet(p.goal, state);
          const reported = events.some((e) => e.type === "goal_reached");
          const misses = events.filter((e) => e.type === "target_selected" && e.outcome === "miss").length;
          const actions = events.filter((e) => e.type === "action").length;
          const passed = reducerOk && reported && body.revision === p.spec.revision;
          p.lastTest = {
            at: new Date().toISOString(),
            goal: p.goal.text,
            passed,
            events: events.length,
            reducerVerified: reducerOk,
            detail: passed
              ? `Done in ${actions} action${actions === 1 ? "" : "s"}${misses ? ` with ${misses} missed tap${misses === 1 ? "" : "s"}` : ""}. Checked against the reducer.`
              : body.revision !== p.spec.revision
                ? "The design changed during the test. Try again."
                : `Not completed yet (${actions} actions, ${rejected} rejected${misses ? `, ${misses} missed taps` : ""}).`,
          };
          return recheck(p, court);
        }),
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.get("/api/projects/:id/export.zip", async (req, reply) => {
    try {
      const id = idParam(req);
      const sanitized = String((req.query as { sanitized?: string }).sanitized ?? "0") === "1";
      const emit = runEmitter(bus, { requestId: randomUUID(), runId: randomUUID(), projectId: id });
      const before = await store.get(id);
      if(before.questions.some(q=>q.id==="purpose"&&!q.answer))throw new StoreError("Choose the shop's main task first.",409);
      if (!before.spec && before.plan) {
        const pp = await ensureAssets(id, emit, new AbortController().signal);
        const arts = [];
        for (const a of pp.assets) {
          const bytes = await store.readAsset(pp.id, a.file);
          if (bytes) arts.push({ artifact: a.artifact, bytes, path: a.file });
        }
        const zip = buildPlanZip(pp, arts, receiptFor(pp, sanitized), sanitized);
        emit("export", "ok", `Plan ZIP ready, ${zip.byteLength} bytes`, { bytes: zip.byteLength });
        return reply.type("application/zip").header("content-disposition", `attachment; filename="plan${sanitized ? "-sanitized" : ""}.zip"`).header("cache-control", "no-store").send(Buffer.from(zip));
      }
      if (!before.spec) throw new StoreError("choose a direction first", 409);
      emit("export", "started", "Packing the ZIP");
      const p = await ensureAssets(id, emit, new AbortController().signal);
      const court = await courtFromAssets(p);
      const html = exportHtml(p, court);
      const checks = [...runChecks(p.spec!, p.brief, p.goal, html, p.lastTest), ...(await qualityChecks(p, html, emit))];
      await store.mutate(id, (q) => {
        q.checks = checks;
        return q;
      });
      if(checks.some(c=>c.id==="shield-export"&&c.status==="fail"))throw new StoreError("Export blocked: the document failed its offline security policy.",422);
      const artifacts = [];
      for (const a of p.assets) {
        const bytes = await store.readAsset(p.id, a.file);
        if (bytes) artifacts.push({ artifact: a.artifact, bytes, path: a.file });
      }
      const skills = selectProjectSkills(opts.broker, p);
      const sel = p.directions.find((d) => d.direction.id === p.selectedId);
      const zip = buildZip({
        project: sanitized ? { ...p, raw: "" } : p,
        indexHtml: html,
        checks,
        artifacts,
        layoutName: recipeName(p.spec!.layout),
        rationale: sel?.direction.rationale ?? "",
        skills: [...skills.mandatory, ...skills.optional].map((s) => `${s.id}: ${s.reason}`),
        sanitized,
        receipt: receiptFor(p, sanitized),
      });
      emit("export", "ok", `ZIP ready, ${zip.byteLength} bytes`, { bytes: zip.byteLength, files: artifacts.length + 15 });
      const slug = (p.spec!.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site").slice(0, 40);
      return reply
        .type("application/zip")
        .header("content-disposition", `attachment; filename="${slug}${sanitized ? "-sanitized" : ""}.zip"`)
        .header("cache-control", "no-store")
        .send(Buffer.from(zip));
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.get("/api/projects/:id/public-spec", async (req, reply) => {
    try {
      const p = await store.get(idParam(req));
      if (!p.spec || !p.goal) throw new StoreError("choose a direction first", 409);
      const spec = { ...structuredClone(p.spec), locked: [] };
      return {
        file: { format: PLAYTEST_FILE_FORMAT, spec, goal: p.goal },
        shared: ["Site title and tagline", "Layout and design tokens", "Every visible item and its text", "The task testers will try"],
        notShared: ["Your original words", "The brief and its notes", "Edit history and snapshots", "Model logs and receipts", "Any keys or files on this device"],
        destination: "You upload this file to the Playtest host yourself. Once uploaded, Cloudflare processes testers' anonymous taps and optional notes for 30 minutes.",
      };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.get("/api/projects/:id/next-task", async (req, reply) => {
    try {
      const p = await store.get(idParam(req));
      if (!p.spec) throw new StoreError("choose a direction first", 409);
      const html = exportHtml(p, await courtFromAssets(p));
      return { prompt: nextTaskPrompt(p, runChecks(p.spec, p.brief, p.goal, html, p.lastTest)) };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.get("/api/projects/:id/receipt", async (req, reply) => {
    try {
      return { receipt: receiptFor(await store.get(idParam(req)), false) };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  app.post("/api/projects/:id/model-edit", { bodyLimit: 4 * 1024 }, async (req, reply) => {
    try {
      const body = z.strictObject({ instruction: z.string().trim().min(1).max(200) }).parse(req.body);
      const id = idParam(req);
      const p = await store.get(id);
      if (!p.spec) throw new StoreError("choose a direction first", 409);
      const s = await status();
      if (!s.chosen) throw new StoreError("No local model is installed, so model edits are unavailable. The controls still work.", 503);
      let requests = 0;
      const client = chatClient(() => {
        requests++;
        counters.modelRequests++;
      });
      const t = p.spec.tokens;
      const current = { "tokens.typeScale": t.typeScale, "tokens.baseSizePx": t.baseSizePx, "tokens.density": t.density, "tokens.motion": t.motion, "tokens.radiusPx": t.radiusPx, "tokens.contrast": t.contrast, "tokens.typePair": t.typePair };
      const a: ModelAttempt = { n: 1, purpose: "edit", model: s.chosen, digest: s.digest, startedAt: new Date().toISOString(), wallMs: 0, ok: false, error: null, truncated: false, done_reason: null, prompt_eval_count: null, eval_count: null, load_duration: null, total_duration: null, prompt_eval_duration: null, eval_duration: null };
      const r = await client.chat({
        model: s.chosen,
        format: EDIT_WIRE_JSON_SCHEMA,
        signal: AbortSignal.timeout(60_000),
        numPredict: 256,
        messages: [
          { role: "system", content: "You change design tokens. typeScale ranges 1.1 to 1.6 (heading size ratio). density ranges 0 (roomy, more spacing) to 1 (compact, less spacing). motion is none, subtle or lively. Change only the fields the instruction is about, by a moderate step. Return only JSON with ops." },
          { role: "user", content: JSON.stringify({ current, skills:await editContext(opts.broker,opts.broker.skills,p), choices:p.brief?decisions(p.brief):[], confirmed:p.brief?concepts(p.brief,p.reviews).filter(r=>r.decision==="accept").map(r=>r.term):[], instruction: body.instruction }) },
        ],
      });
      Object.assign(a, { wallMs: r.wallMs, done_reason: r.done_reason, prompt_eval_count: r.prompt_eval_count, eval_count: r.eval_count, load_duration: r.load_duration, total_duration: r.total_duration, prompt_eval_duration: r.prompt_eval_duration, eval_duration: r.eval_duration });
      let ops: EditOp[] = [];
      try {
        const parsed = EditWireSchema.parse(JSON.parse(r.content));
        ops = parsed.ops.map((o) => ({ path: o.path, value: o.value }));
        a.ok = true;
      } catch (e) {
        a.error = `model output rejected: ${(e as Error).message.slice(0, 160)}`;
      }
      if (!a.ok) {
        await store.mutate(id, (q) => {
          q.ledger.modelRequests += requests;
          q.ledger.attempts = [...q.ledger.attempts, a].slice(-40);
          return q;
        });
        return reply.code(422).send({ error: a.error, attempt: a });
      }
      const out = await edit(id, ops, `Model edit: ${body.instruction}`, "model", undefined, [a], requests);
      return { project: out, attempt: a, ops };
    } catch (e) {
      return sendError(reply, e);
    }
  });

  if (opts.voice) installVoice(app, opts.voice, bus, store);

  app.addHook("onClose", async () => {
    for (const c of runs.values()) c.abort();
  });

  return { app, token, store, bus, counters };
}

