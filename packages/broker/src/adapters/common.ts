import type { AdapterManifest, Artifact, CapabilityRequest, ExecuteResult, MeasuredUsage, PriceEvidence, ProbeResult } from "@intentos/contracts";
import type { ArtifactStore } from "../store";
import { digestOf } from "../digest";

export const FREE_LOCAL: PriceEvidence = { costClass: "free_local", amountInr: 0, source: "runs on this device", checkedAt: null, expiresAt: null };

export function localUsage(wallMs: number): MeasuredUsage {
  return { wallMs: Math.round(wallMs), modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null };
}

export function failure(error: string, wallMs: number, retryable = true): ExecuteResult {
  return { ok: false, error, usage: localUsage(wallMs), retryable, ambiguousBilling: false };
}

export function inputDigest(req: CapabilityRequest, inputs: Artifact[]): string {
  return digestOf({ constraints: req.constraints, inputs: inputs.map((a) => a.digest) });
}

export async function storeOutput(store: ArtifactStore, manifest: AdapterManifest, req: CapabilityRequest, inputs: Artifact[], bytes: Uint8Array, mediaType: string): Promise<Artifact> {
  return store.put(bytes, {
    mediaType,
    source: `${manifest.provider} ${manifest.version}`,
    license: manifest.license,
    attribution: manifest.attribution,
    provenance: { adapterId: manifest.id, operation: req.operation, inputDigest: inputDigest(req, inputs) },
  });
}

export function str(req: CapabilityRequest, key: string, fallback: string): string {
  const v = req.constraints[key];
  return typeof v === "string" ? v : fallback;
}

export function num(req: CapabilityRequest, key: string, fallback: number): number {
  const v = req.constraints[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

export const available = (detail: string): ProbeResult => ({ available: true, detail });
export const unavailable = (reason: string, recovery: string | null = null): ProbeResult => ({ available: false, reason, recovery });

export function manifest(partial: Omit<AdapterManifest, "platforms" | "offline" | "attribution" | "authorizationScopes" | "price" | "dataDestinations" | "fallbackIds"> & Partial<AdapterManifest>): AdapterManifest {
  return {
    platforms: ["any"],
    offline: true,
    attribution: null,
    authorizationScopes: [],
    price: FREE_LOCAL,
    dataDestinations: [],
    fallbackIds: [],
    ...partial,
  };
}

export const noopCancel = async () => undefined;

