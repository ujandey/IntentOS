import type { Palette } from "@intentos/contracts";
import { mix } from "./color";

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function patternArt(seed: string, palette: Palette, motif: "pattern" | "court", w = 400, h = 300): string {
  const n = hash(seed);
  const tones = [palette.accent, mix(palette.accent, palette.surface, 0.45), mix(palette.ink, palette.surface, 0.3), mix(palette.accent, palette.ink, 0.35)];
  const pick = (i: number) => tones[((n >>> (i * 3)) + i) % tones.length]!;
  const base = mix(palette.surface, palette.accent, 0.12);
  const s: string[] = [];
  if (motif === "court") {
    const k = 30 + (n % 20);
    s.push(`<g fill="none" stroke="${pick(1)}" stroke-width="5"><rect x="${k}" y="${k}" width="${w - k * 2}" height="${h - k * 2}"/><line x1="${k}" y1="${h / 2}" x2="${w / 2 - 50}" y2="${h / 2}"/><line x1="${w / 2 + 50}" y1="${h / 2}" x2="${w - k}" y2="${h / 2}"/><line x1="${w / 2 - 50}" y1="${k}" x2="${w / 2 - 50}" y2="${h - k}"/><line x1="${w / 2 + 50}" y1="${k}" x2="${w / 2 + 50}" y2="${h - k}"/></g><line x1="${w / 2}" y1="${k - 14}" x2="${w / 2}" y2="${h - k + 14}" stroke="${pick(2)}" stroke-width="7"/>`);
  } else {
    switch (n % 4) {
      case 0:
        for (let i = 0; i < 7; i++) s.push(`<circle cx="${w * (0.55 + (n % 30) / 100)}" cy="${h * 0.62}" r="${26 + i * 32}" fill="none" stroke="${pick(i % 4)}" stroke-width="${12 - i}"/>`);
        break;
      case 1:
        for (let i = -6; i < 14; i++) s.push(`<rect x="${i * 38}" y="-80" width="16" height="${h + 160}" fill="${pick(i & 3)}" transform="rotate(${20 + (n % 30)} ${w / 2} ${h / 2})"/>`);
        break;
      case 2:
        {
          const cw = w / 8;
          const ch = h / 6;
          const k = Math.min(cw, ch) / 50;
          for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) if (((n >>> ((x * 3 + y) % 28)) & 3) !== 0) s.push(`<circle cx="${((x + 0.5) * cw).toFixed(1)}" cy="${((y + 0.5) * ch).toFixed(1)}" r="${((8 + ((x * y + n) % 10)) * k).toFixed(1)}" fill="${pick((x + y) % 4)}"/>`);
        }
        break;
      default:
        for (let i = 0; i < 5; i++) s.push(`<path d="M0 ${(h - (i * h) / 6.5).toFixed(1)} Q ${w / 2} ${(h * 0.6 - (i * h) / 6.5 - (n % 40)).toFixed(1)} ${w} ${(h - (i * h) / 6.5).toFixed(1)} V ${h} H 0 Z" fill="${pick(i)}" opacity="${(0.35 + i * 0.13).toFixed(2)}"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"><rect width="${w}" height="${h}" fill="${base}"/>${s.join("")}</svg>`;
}
