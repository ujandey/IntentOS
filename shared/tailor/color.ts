// Colour maths shared by the on-device image reader and the Worker's page reader.

export interface Rgb { r: number; g: number; b: number }

export function hexToRgb(hex: string): Rgb | null {
  let h = hex.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3,4}$/.test(h)) h = h.slice(0, 3).split("").map((c) => c + c).join("");
  if (/^[0-9a-f]{8}$/.test(h)) h = h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/.test(h)) return null;
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s, l };
}

/** Relative luminance (WCAG), 0..1. */
export function luminance({ r, g, b }: Rgb): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export interface PaletteSummary {
  palette: string[];
  luminance: number;
  saturation: number;
  hue?: number;
  warm?: boolean;
}

/**
 * Summarise weighted colours. `weights` are pixel counts or occurrence counts.
 * Luminance is perceptual lightness (HSL l) averaged by weight; hue is the
 * weighted circular mean of the saturated colours only.
 */
export function summarise(colors: { rgb: Rgb; weight: number }[], max = 5): PaletteSummary | null {
  const total = colors.reduce((n, c) => n + c.weight, 0);
  if (!total) return null;
  let light = 0, sat = 0, x = 0, y = 0, satWeight = 0;
  for (const c of colors) {
    const hsl = rgbToHsl(c.rgb);
    light += hsl.l * c.weight;
    sat += hsl.s * c.weight;
    if (hsl.s > 0.25 && hsl.l > 0.12 && hsl.l < 0.9) {
      const w = c.weight * hsl.s;
      x += Math.cos((hsl.h * Math.PI) / 180) * w;
      y += Math.sin((hsl.h * Math.PI) / 180) * w;
      satWeight += w;
    }
  }
  const sorted = [...colors].sort((a, b) => b.weight - a.weight);
  const palette: string[] = [];
  for (const c of sorted) {
    if (palette.length >= max) break;
    const near = palette.some((p) => {
      const q = hexToRgb(p)!;
      return Math.abs(q.r - c.rgb.r) + Math.abs(q.g - c.rgb.g) + Math.abs(q.b - c.rgb.b) < 60;
    });
    if (!near) palette.push(rgbToHex(c.rgb));
  }
  const out: PaletteSummary = { palette, luminance: +(light / total).toFixed(3), saturation: +(sat / total).toFixed(3) };
  if (satWeight > 0) {
    const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    out.hue = Math.round(h);
    out.warm = h < 70 || h > 300;
  }
  return out;
}

