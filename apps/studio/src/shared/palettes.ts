import type { Palette } from "@intentos/contracts";
import { HUE_FAMILIES, inHueFamily } from "./color";

export interface NamedPalette {
  id: string;
  name: string;
  dark: boolean;
  palette: Palette;
}

export const PALETTES: NamedPalette[] = [
  { id: "floodlight", name: "Floodlight", dark: true, palette: { bg: "#0e1012", surface: "#181b1f", ink: "#f4f4ef", muted: "#a3a9ae", accent: "#e3f24a", accentInk: "#0e1012" } },
  { id: "scoreboard", name: "Scoreboard amber", dark: true, palette: { bg: "#0b1020", surface: "#141b30", ink: "#eef2f7", muted: "#9aa6b8", accent: "#ffb000", accentInk: "#0b1020" } },
  { id: "night-ink", name: "Night ink", dark: true, palette: { bg: "#121212", surface: "#1d1d1d", ink: "#f5f1e8", muted: "#aaa398", accent: "#ff6a3d", accentInk: "#121212" } },
  { id: "violet-night", name: "Violet night", dark: true, palette: { bg: "#140f22", surface: "#1f1833", ink: "#f3effa", muted: "#b0a6c4", accent: "#b48cff", accentInk: "#140f22" } },
  { id: "court-night", name: "Court green", dark: true, palette: { bg: "#0c1a14", surface: "#13271e", ink: "#eef6f0", muted: "#9fb8aa", accent: "#52e08f", accentInk: "#0c1a14" } },
  { id: "late-edition", name: "Late edition", dark: true, palette: { bg: "#16150f", surface: "#201e17", ink: "#efe9dc", muted: "#aba391", accent: "#e2b54e", accentInk: "#16150f" } },
  { id: "poster-paper", name: "Poster paper", dark: false, palette: { bg: "#f2efe6", surface: "#ffffff", ink: "#111111", muted: "#575757", accent: "#ff4d00", accentInk: "#111111" } },
  { id: "newsprint", name: "Newsprint", dark: false, palette: { bg: "#f4f1ea", surface: "#fffdf8", ink: "#1a1a1a", muted: "#5a5750", accent: "#c8102e", accentInk: "#ffffff" } },
  { id: "chalk", name: "Chalk blue", dark: false, palette: { bg: "#fafaf7", surface: "#ffffff", ink: "#1b2a3a", muted: "#556270", accent: "#1f5fbf", accentInk: "#ffffff" } },
  { id: "tea-garden", name: "Tea garden", dark: false, palette: { bg: "#fbf7ef", surface: "#ffffff", ink: "#22201c", muted: "#6a6359", accent: "#2f6b4f", accentInk: "#ffffff" } },
  { id: "masala", name: "Masala", dark: false, palette: { bg: "#fff8f0", surface: "#ffffff", ink: "#2a1a12", muted: "#6e5a4c", accent: "#b5451b", accentInk: "#ffffff" } },
  { id: "mono", name: "Black and white", dark: false, palette: { bg: "#ffffff", surface: "#f3f3f1", ink: "#0a0a0a", muted: "#555555", accent: "#0a0a0a", accentInk: "#ffffff" } },
  { id: "lilac", name: "Lilac", dark: false, palette: { bg: "#f7f4fb", surface: "#ffffff", ink: "#241b33", muted: "#5f5470", accent: "#6b3fa0", accentInk: "#ffffff" } },
  { id: "sea", name: "Sea glass", dark: false, palette: { bg: "#f2f7f8", surface: "#ffffff", ink: "#10262b", muted: "#4f6569", accent: "#0b7a83", accentInk: "#ffffff" } },
];

export function bannedFamilies(avoidTexts: string[]): string[] {
  const fams: string[] = [];
  for (const t of avoidTexts) {
    const m = /^no (\w+)$/i.exec(t.trim());
    if (m && HUE_FAMILIES[m[1]!.toLowerCase()]) fams.push(m[1]!.toLowerCase());
  }
  return [...new Set(fams)];
}

export function paletteViolations(p: Palette, families: string[]): { token: keyof Palette; value: string; family: string }[] {
  const out: { token: keyof Palette; value: string; family: string }[] = [];
  for (const fam of families) {
    const def = HUE_FAMILIES[fam];
    if (!def) continue;
    for (const k of Object.keys(p) as (keyof Palette)[]) if (inHueFamily(p[k], def)) out.push({ token: k, value: p[k], family: fam });
  }
  return out;
}

export function allowedPalettes(families: string[]): NamedPalette[] {
  return PALETTES.filter((p) => paletteViolations(p.palette, families).length === 0);
}

