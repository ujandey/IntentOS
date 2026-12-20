import type { Goal, SiteSpec } from "./sitespec";

export type RenderMode = "preview" | "export" | "playtest";

export interface RenderOptions {
  mode: RenderMode;
  nonce: string | null;
  goal: Goal | null;
  assets: { courtSvg: string | null };
}

export type RenderSiteHTML = (spec: SiteSpec, opts: RenderOptions) => string;

