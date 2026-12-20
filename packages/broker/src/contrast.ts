import type { Palette } from "@intentos/contracts";

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => channel(parseInt(h, 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi! + 0.05) / (lo! + 0.05)) * 100) / 100;
}

export interface ContrastPair {
  name: string;
  fg: string;
  bg: string;
  ratio: number;
  required: number;
  passes: boolean;
}

export function auditPalette(p: Palette, minBody = 4.5): ContrastPair[] {
  const pairs: [string, string, string, number][] = [
    ["ink on bg", p.ink, p.bg, minBody],
    ["ink on surface", p.ink, p.surface, minBody],
    ["muted on bg", p.muted, p.bg, minBody],
    ["accentInk on accent", p.accentInk, p.accent, minBody],
    ["accent on bg (large text / UI)", p.accent, p.bg, 3],
  ];
  return pairs.map(([name, fg, bg, required]) => {
    const ratio = contrastRatio(fg, bg);
    return { name, fg, bg, ratio, required, passes: ratio >= required };
  });
}

export function hueDegrees(hex: string): number | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return null;
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 0.08) return null;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

