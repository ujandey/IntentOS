import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Adapter, AdapterManifest, Artifact, BrokerEvent, CapabilityRequest, ExecuteResult, Operation, PriceEvidence } from "@intentos/contracts";
import { manifest } from "../src/adapters/common";
import type { AdapterContext, RegisteredAdapter } from "../src/types";

export async function tempDir(label = "broker"): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(path.join(tmpdir(), `intentos-${label}-`));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export function req(id: string, operation: Operation, outputMime: string, extra: Partial<CapabilityRequest> = {}): CapabilityRequest {
  return {
    id,
    operation,
    outputMime,
    constraints: {},
    inputArtifactIds: [],
    acceptableSubstitutions: [],
    locality: "local_only",
    licenseRequirement: "redistributable",
    budgetInr: 0,
    dependsOn: [],
    ...extra,
  };
}

export function events() {
  const list: BrokerEvent[] = [];
  return { list, onEvent: (e: BrokerEvent) => list.push(e) };
}

export interface FakeSpec {
  id: string;
  operation: Operation;
  outputMime?: string;
  transport?: AdapterManifest["transport"];
  price?: PriceEvidence;
  remote?: boolean;
  license?: string;
  timeoutMs?: number;
  inputTypes?: string[];
  available?: boolean;
  fallbackIds?: string[];
  lane?: "model" | "tool";
  run?: (r: CapabilityRequest, inputs: Artifact[], signal: AbortSignal, ctx: AdapterContext) => Promise<ExecuteResult>;
}

export interface FakeHandle {
  calls: { execute: number; probe: number; estimate: number };
}

export function fake(spec: FakeSpec): (ctx: AdapterContext) => RegisteredAdapter & FakeHandle {
  return (ctx) => {
    const calls = { execute: 0, probe: 0, estimate: 0 };
    const mime = spec.outputMime ?? "text/plain";
    const m = manifest({
      id: spec.id,
      provider: `fake ${spec.id}`,
      version: "1",
      operations: [spec.operation],
      inputTypes: spec.inputTypes ?? [],
      outputTypes: [mime],
      transport: spec.transport ?? (spec.remote ? "authenticated_api" : "library"),
      offline: !spec.remote,
      dataDestinations: spec.remote ? ["api.example.test"] : [],
      license: spec.license ?? "original",
      timeoutMs: spec.timeoutMs ?? 1000,
      price: spec.price ?? { costClass: "free_local", amountInr: 0, source: "test", checkedAt: null, expiresAt: null },
      fallbackIds: spec.fallbackIds ?? [],
    });
    const adapter: Adapter = {
      manifest: m,
      probe: async () => {
        calls.probe++;
        return spec.available === false ? { available: false, reason: "test says no", recovery: null } : { available: true, detail: "test" };
      },
      estimate: async () => {
        calls.estimate++;
        return m.price;
      },
      execute: async (r, inputs, signal) => {
        calls.execute++;
        if (spec.run) return spec.run(r, inputs, signal, ctx);
        const text = `${spec.id}:${JSON.stringify(r.constraints)}:${inputs.map((a) => a.digest).join(",")}`;
        const art = await ctx.store.put(new TextEncoder().encode(text), { mediaType: mime, source: spec.id, license: m.license, attribution: null, provenance: { adapterId: spec.id, operation: r.operation, inputDigest: "x" } });
        return { ok: true, artifacts: [art], usage: { wallMs: 1, modelRequests: 0, remoteRequests: spec.remote ? 1 : 0, feeInr: m.price.amountInr, tokensIn: null, tokensOut: null }, limitations: [] };
      },
      validate: async (res) => (res.ok ? { ok: true, problems: [] } : { ok: false, problems: [res.error] }),
      cancel: async () => undefined,
      dispose: async () => undefined,
    };
    return { adapter, lane: spec.lane ?? "tool", calls };
  };
}

export const PRICED = (amountInr: number | null, costClass: PriceEvidence["costClass"] = "metered"): PriceEvidence => ({
  costClass,
  amountInr,
  source: "test price table v1",
  checkedAt: "2026-12-19T00:00:00Z",
  expiresAt: "2099-01-01T00:00:00Z",
});

