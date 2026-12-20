export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a hex colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export interface HueBan {
  name: string;
  from: number;
  to: number;
}

export const HUE_FAMILIES: Record<string, HueBan> = {
  red: { name: "red", from: 345, to: 15 },
  orange: { name: "orange", from: 15, to: 45 },
  yellow: { name: "yellow", from: 45, to: 70 },
  green: { name: "green", from: 70, to: 165 },
  teal: { name: "teal", from: 165, to: 195 },
  blue: { name: "blue", from: 195, to: 255 },
  purple: { name: "purple", from: 255, to: 300 },
  pink: { name: "pink", from: 300, to: 345 },
};

export const COLOUR_WORDS: Record<string, keyof typeof HUE_FAMILIES> = {
  purple: "purple",
  violet: "purple",
  lavender: "purple",
  indigo: "purple",
  baingani: "purple",
  jamuni: "purple",
  magenta: "pink",
  pink: "pink",
  gulabi: "pink",
  red: "red",
  laal: "red",
  lal: "red",
  orange: "orange",
  yellow: "yellow",
  peela: "yellow",
  green: "green",
  hara: "green",
  teal: "teal",
  blue: "blue",
  neela: "blue",
};

export function inHueFamily(hex: string, fam: HueBan): boolean {
  const { h, s, l } = hexToHsl(hex);
  if (s < 0.15 || l < 0.08 || l > 0.95) return false;
  return fam.from <= fam.to ? h >= fam.from && h < fam.to : h >= fam.from || h < fam.to;
}

