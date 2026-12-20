import type { Goal, RenderMode, SiteSpec } from "@intentos/contracts";

export interface RuntimeConfig {
  v: 1;
  spec: SiteSpec;
  mode: RenderMode;
  nonce: string | null;
  goal: Goal | null;
  storageKey: string;
}
