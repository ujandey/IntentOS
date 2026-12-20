import { createHash } from "node:crypto";
import type { Palette } from "@intentos/contracts";
import { courtSvg, type CourtSvgOptions } from "../court";
import { searchAssets } from "../assets/catalogue";
import { auditPalette } from "../contrast";

export const ALLOWED_TOOLS = ["assets_search", "generate_court_svg", "audit_design_tokens"] as const;
export type AllowedTool = (typeof ALLOWED_TOOLS)[number];

export function generateCourt(palette: Palette, opts: CourtSvgOptions) {
  const svg = courtSvg(palette, opts);
  const bytes = Buffer.byteLength(svg, "utf8");
  return { svg, bytes, sha256: createHash("sha256").update(svg).digest("hex") };
}

export function assetsSearch(query: string, kind: string | null, limit: number) {
  return { results: searchAssets(query, kind, limit).map(({ id, title, kind: k, mediaType, tags, license, score }) => ({ id, title, kind: k, mediaType, tags, license, score })) };
}

export function auditTokens(palette: Palette, minContrast: number) {
  const pairs = auditPalette(palette, minContrast);
  return { pairs, ok: pairs.every((p) => p.passes) };
}

