import type { Adapter, AdapterManifest } from "@intentos/contracts";
import type { ArtifactStore } from "./store";

export type Lane = "model" | "tool";

export interface RegisteredAdapter {
  adapter: Adapter;
  lane: Lane;
}

export interface AdapterContext {
  store: ArtifactStore;
}

export const REDISTRIBUTABLE_LICENSES = new Set(["original", "user-owned", "MIT", "Apache-2.0", "CC0-1.0", "CC-BY-4.0", "OFL-1.1"]);

export function isRemote(m: AdapterManifest): boolean {
  return m.transport === "authenticated_api" || m.dataDestinations.length > 0 || !m.offline;
}

export function emptyUsage() {
  return { wallMs: 0, modelRequests: 0, remoteRequests: 0, feeInr: 0 as number | null, tokensIn: null as number | null, tokensOut: null as number | null };
}

