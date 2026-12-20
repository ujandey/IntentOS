import type { Palette } from "@intentos/contracts";
import { mix } from "./color";

export interface CourtSvgOptions {
  orientation?: "landscape" | "portrait";
  lines?: "ink" | "accent";
  shuttle?: boolean;
  title?: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const KEYS = ["bg", "surface", "ink", "muted", "accent", "accentInk"] as const;

export const COURT_CM = { length: 1340, width: 610, singlesInset: 46, shortService: 198, doublesLongService: 76, line: 4 } as const;

export function courtSvg(palette: Palette, opts: CourtSvgOptions = {}): string {
  for (const k of KEYS) if (typeof palette[k] !== "string" || !HEX.test(palette[k])) throw new Error(`palette.${k} must be a #rrggbb colour`);
  const { length: L, width: WD, singlesInset: SI, shortService: SS, doublesLongService: DL, line: LN } = COURT_CM;
  const portrait = opts.orientation === "portrait";
  const lineColor = opts.lines === "accent" ? palette.accent : palette.ink;
  const floor = mix(palette.surface, palette.accent, 0.1);
  const margin = 60;
  const W = L + margin * 2;
  const H = WD + margin * 2;
  const x0 = margin;
  const y0 = margin;
  const mid = x0 + L / 2;
  const h = LN / 2;
  const r = (x: number, y: number, w: number, hh: number) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}"/>`;
  const lines = [
    r(x0 - h, y0 - h, L + LN, LN),
    r(x0 - h, y0 + WD - h, L + LN, LN),
    r(x0 - h, y0 + SI - h, L + LN, LN),
    r(x0 - h, y0 + WD - SI - h, L + LN, LN),
    r(x0 - h, y0 - h, LN, WD + LN),
    r(x0 + L - h, y0 - h, LN, WD + LN),
    r(x0 + DL - h, y0 - h, LN, WD + LN),
    r(x0 + L - DL - h, y0 - h, LN, WD + LN),
    r(mid - SS - h, y0 - h, LN, WD + LN),
    r(mid + SS - h, y0 - h, LN, WD + LN),
    r(x0 - h, y0 + WD / 2 - h, L / 2 - SS + LN, LN),
    r(mid + SS - h, y0 + WD / 2 - h, L / 2 - SS + LN, LN),
  ].join("");
  const net = `<rect x="${mid - 3}" y="${y0 - 34}" width="6" height="${WD + 68}" fill="${palette.accent}"/><circle cx="${mid}" cy="${y0 - 34}" r="9" fill="${palette.accent}"/><circle cx="${mid}" cy="${y0 + WD + 34}" r="9" fill="${palette.accent}"/>`;
  const shuttle = opts.shuttle
    ? `<path d="M${x0 + 180} ${y0 + 470} Q ${mid} ${y0 - 260} ${x0 + L - 260} ${y0 + 150}" fill="none" stroke="${palette.accent}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 22"/><g transform="translate(${x0 + L - 260} ${y0 + 150}) rotate(35)"><path d="M0 0 L-46 -20 L-46 20 Z" fill="${palette.surface}" stroke="${lineColor}" stroke-width="3" stroke-linejoin="round"/><circle r="11" fill="${palette.accent}"/></g>`
    : "";
  const body = `<rect width="${W}" height="${H}" fill="${palette.bg}"/><rect x="${x0}" y="${y0}" width="${L}" height="${WD}" fill="${floor}"/><g fill="${lineColor}">${lines}</g>${net}${shuttle}`;
  const title = (opts.title ?? "Badminton court diagram").replace(/[<>&"']/g, "").slice(0, 80);
  const content = portrait ? `<g transform="translate(${H} 0) rotate(90)">${body}</g>` : body;
  const [vw, vh] = portrait ? [H, W] : [W, H];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}" role="img"><title>${title}</title>${content}</svg>`;
}
