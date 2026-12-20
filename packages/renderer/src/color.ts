import type { Palette, Tokens } from "@intentos/contracts";

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}

export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function towardContrast(fg: string, bgs: string[], min: number): string {
  const ok = (c: string) => bgs.every((bg) => contrast(c, bg) >= min);
  if (ok(fg)) return fg;
  const darkBg = bgs.reduce((s, bg) => s + luminance(bg), 0) / bgs.length < 0.18;
  const target = darkBg ? "#ffffff" : "#000000";
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(fg, target, t);
    if (ok(c)) return c;
  }
  return target;
}

export interface ResolvedPalette extends Palette {
  line: string;
  accentText: string;
  focus: string;
  isDark: boolean;
}

export function resolvePalette(tokens: Tokens): ResolvedPalette {
  const p = tokens.palette;
  const isDark = luminance(p.bg) < 0.18;
  if (tokens.contrast === "high") {
    const extreme = isDark ? "#ffffff" : "#000000";
    const bg = isDark ? mix(p.bg, "#000000", 0.5) : mix(p.bg, "#ffffff", 0.6);
    const surface = isDark ? mix(p.surface, "#000000", 0.35) : mix(p.surface, "#ffffff", 0.6);
    const ink = extreme;
    const muted = towardContrast(p.muted, [bg, surface], 7);
    const accent = towardContrast(p.accent, [bg, surface], 4.5);
    const accentInk = towardContrast(p.accentInk, [accent], 7);
    const accentText = towardContrast(p.accent, [bg, surface], 7);
    return { bg, surface, ink, muted, accent, accentInk, line: ink, accentText, focus: accentText, isDark };
  }
  const accentText = towardContrast(p.accent, [p.bg, p.surface], 4.5);
  return { ...p, line: mix(p.ink, p.bg, 0.78), accentText, focus: towardContrast(p.accent, [p.bg, p.surface], 3), isDark };
}
