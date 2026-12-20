import { useEffect, useState } from "react";
import type { Direction, Palette } from "../../../shared/tailor";

// Draws each look as a flat image for the WebGL carousel: the same sketch as Preview.tsx, on a 2D canvas.
// Plain canvas drawing only (no SVG foreignObject), so the result is never a tainted texture.
// The carousel shows about the middle 90% of the image, so everything that matters stays inside MARGIN.

const W = 1280;
const H = 800;
const MARGIN = 100;
const SANS = '"Bricolage Grotesque Variable", "Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const SERIF = 'Georgia, "Times New Roman", serif';
const IMPACT = 'Impact, "Arial Black", sans-serif';

type Ctx = CanvasRenderingContext2D;
type Rgb = [number, number, number];

function rgb(color: string): Rgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? m[1]!.split("").map((c) => c + c).join("") : m[1]!;
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `color` at `a` opacity. Colours that are not plain hex come back unchanged. */
function fade(color: string, a: number): string {
  const c = rgb(color);
  return c ? `rgba(${c[0]},${c[1]},${c[2]},${a})` : color;
}

/** `t` of `b` mixed into `a`. Falls back to `a` when either is not plain hex. */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  if (!x || !y) return a;
  const ch = (i: 0 | 1 | 2) => Math.round(x[i] + (y[i] - x[i]) * t);
  return `rgb(${ch(0)},${ch(1)},${ch(2)})`;
}

function onColor(color: string): string {
  const c = rgb(color);
  if (!c) return "#ffffff";
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 > 0.55 ? "#111111" : "#ffffff";
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r = 0) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function fillBox(ctx: Ctx, color: string | CanvasGradient, x: number, y: number, w: number, h: number, r = 0) {
  ctx.fillStyle = color;
  box(ctx, x, y, w, h, r);
  ctx.fill();
}

function glow(ctx: Ctx, color: string, x: number, y: number, r: number, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, fade(color, a));
  g.addColorStop(1, fade(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function spacing(ctx: Ctx, px: number) {
  if ("letterSpacing" in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Greedy wrap that also breaks a single word wider than the line. */
function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const lines: string[] = [];
  let line = "";
  const push = (word: string) => {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxW) { line = next; return; }
    if (line) { lines.push(line); line = ""; }
    if (ctx.measureText(word).width <= maxW) { line = word; return; }
    let part = "";
    for (const ch of Array.from(word)) {
      if (part && ctx.measureText(part + ch).width > maxW) { lines.push(part); part = ch; } else part += ch;
    }
    line = part;
  };
  text.split(/\s+/).filter(Boolean).forEach(push);
  if (line) lines.push(line);
  return lines;
}

interface TitleOpts {
  x: number;
  top: number;
  maxW: number;
  size: number;
  min: number;
  lines: number;
  family: string;
  weight: number;
  leading?: number;
  track?: number;
  fill: string | CanvasGradient;
  shadow?: { color: string; blur: number };
  prefix?: { text: string; fill: string };
  suffix?: { text: string; fill: string };
}

/** Draws the headline as large as fits in `lines` lines; returns the y of its bottom edge. */
function headline(ctx: Ctx, text: string, o: TitleOpts): number {
  const leading = o.leading ?? 1.02;
  const body = `${o.prefix?.text ?? ""}${text}${o.suffix?.text ?? ""}`;
  let size = o.size;
  let lines: string[] = [];
  for (;;) {
    ctx.font = `${o.weight} ${size}px ${o.family}`;
    spacing(ctx, (o.track ?? 0) * size);
    lines = wrap(ctx, body, o.maxW);
    if (lines.length <= o.lines || size <= o.min) break;
    size = Math.max(o.min, Math.floor(size * 0.92));
  }
  if (lines.length > o.lines) {
    lines = lines.slice(0, o.lines);
    let last = lines[o.lines - 1]!;
    while (last.length > 1 && ctx.measureText(`${last}…`).width > o.maxW) last = last.slice(0, -1);
    lines[o.lines - 1] = `${last.trimEnd()}…`;
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  if (o.shadow) { ctx.shadowColor = o.shadow.color; ctx.shadowBlur = o.shadow.blur; }
  let y = o.top + size * 0.82;
  lines.forEach((line, i) => {
    let x = o.x;
    let rest = line;
    if (i === 0 && o.prefix && rest.startsWith(o.prefix.text)) {
      ctx.fillStyle = o.prefix.fill;
      ctx.fillText(o.prefix.text, x, y);
      x += ctx.measureText(o.prefix.text).width;
      rest = rest.slice(o.prefix.text.length);
    }
    const tail = i === lines.length - 1 && o.suffix && rest.endsWith(o.suffix.text) ? o.suffix : null;
    if (tail) rest = rest.slice(0, -tail.text.length);
    ctx.fillStyle = o.fill;
    ctx.fillText(rest, x, y);
    if (tail) {
      ctx.fillStyle = tail.fill;
      ctx.fillText(tail.text, x + ctx.measureText(rest).width, y);
    }
    y += size * leading;
  });
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  spacing(ctx, 0);
  return o.top + size * 0.82 + size * leading * (lines.length - 1) + size * 0.2;
}

function label(ctx: Ctx, text: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = "left") {
  ctx.font = font;
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
  ctx.textAlign = "left";
}

/** Stand-in lines of body copy. */
function copy(ctx: Ctx, color: string, x: number, y: number, widths: number[], h = 12, gap = 16) {
  widths.forEach((w, i) => fillBox(ctx, fade(color, 0.42), x, y + i * (h + gap), w, h, h / 2));
}

function nav(ctx: Ctx, p: Palette, brand: string, family: string, links = 3) {
  fillBox(ctx, p.accent, MARGIN, 66, 30, 30, 7);
  const name = Array.from(brand).length > 22 ? `${Array.from(brand).slice(0, 21).join("")}…` : brand;
  label(ctx, name, MARGIN + 44, 82, `600 24px ${family}`, p.text);
  for (let i = 0; i < links; i++) fillBox(ctx, fade(p.muted, 0.7), W - MARGIN - 86 - i * 122, 76, 86, 10, 5);
}

function pill(ctx: Ctx, fill: string, ink: string, x: number, y: number, w = 236, h = 64, r = 32) {
  fillBox(ctx, fill, x, y, w, h, r);
  fillBox(ctx, ink, x + 34, y + h / 2 - 5, w - 110, 10, 5);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ax = x + w - 50;
  const ay = y + h / 2;
  ctx.beginPath();
  ctx.moveTo(ax - 12, ay);
  ctx.lineTo(ax + 10, ay);
  ctx.moveTo(ax + 2, ay - 8);
  ctx.lineTo(ax + 10, ay);
  ctx.lineTo(ax + 2, ay + 8);
  ctx.stroke();
}

const NET: [number, number][] = [[8, 20], [22, 8], [36, 26], [52, 12], [68, 30], [84, 10], [94, 34], [14, 48], [30, 56], [48, 44], [62, 58], [80, 50], [92, 62]];

type Painter = (ctx: Ctx, p: Palette, t: string) => void;

const PAINT: Record<Direction["preview"], Painter> = {
  net(ctx, p, t) {
    glow(ctx, p.accent, 1000, 240, 620, 0.2);
    glow(ctx, p.accent2, 240, 760, 520, 0.14);
    const pt = ([x, y]: [number, number]): [number, number] => [x * 12.8, y * 10.6 + 20];
    ctx.strokeStyle = fade(p.accent, 0.42);
    ctx.lineWidth = 2.5;
    NET.forEach((a, i) => NET.slice(i + 1).forEach((b) => {
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= 22) return;
      const [x1, y1] = pt(a);
      const [x2, y2] = pt(b);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }));
    NET.forEach((a) => {
      const [x, y] = pt(a);
      glow(ctx, p.accent, x, y, 26, 0.5);
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    });
    nav(ctx, p, t, SANS);
    const g = ctx.createLinearGradient(MARGIN, 0, MARGIN + 700, 0);
    g.addColorStop(0, p.text);
    g.addColorStop(1, p.accent);
    const bottom = headline(ctx, t, { x: MARGIN, top: 214, maxW: 720, size: 112, min: 62, lines: 3, family: SANS, weight: 800, track: -0.03, fill: g });
    copy(ctx, p.muted, MARGIN, bottom + 24, [470, 380]);
    pill(ctx, p.accent, onColor(p.accent), MARGIN, 596);
    for (let i = 0; i < 3; i++) {
      const x = 700 + i * 166;
      fillBox(ctx, p.surface, x, 580, 148, 110, 12);
      ctx.strokeStyle = fade(p.accent, 0.3);
      ctx.lineWidth = 2;
      box(ctx, x, 580, 148, 110, 12);
      ctx.stroke();
      fillBox(ctx, i === 0 ? p.accent : p.accent2, x + 20, 606, 56 + i * 14, 16, 8);
      fillBox(ctx, fade(p.muted, 0.5), x + 20, 648, 96, 10, 5);
    }
  },

  aurora(ctx, p, t) {
    glow(ctx, p.accent, 150, 60, 640, 0.62);
    glow(ctx, p.accent2, 1180, 320, 620, 0.5);
    glow(ctx, p.accent, 640, 940, 560, 0.4);
    nav(ctx, p, t, SANS);
    const bottom = headline(ctx, t, { x: MARGIN, top: 214, maxW: 600, size: 108, min: 60, lines: 3, family: SANS, weight: 700, track: -0.03, fill: p.text });
    copy(ctx, p.text, MARGIN, bottom + 24, [430, 330]);
    const glass = (x: number, y: number, w: number, h: number, r: number) => {
      fillBox(ctx, "rgba(255,255,255,0.1)", x, y, w, h, r);
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2;
      box(ctx, x, y, w, h, r);
      ctx.stroke();
    };
    glass(MARGIN, 596, 236, 64, 32);
    fillBox(ctx, p.text, MARGIN + 34, 623, 126, 10, 5);
    glass(730, 300, 216, 400, 22);
    glass(966, 300, 214, 190, 22);
    glass(966, 510, 214, 190, 22);
    glow(ctx, p.accent2, 838, 420, 90, 0.75);
    fillBox(ctx, fade(p.text, 0.8), 756, 580, 120, 14, 7);
    fillBox(ctx, fade(p.text, 0.4), 756, 612, 160, 10, 5);
    fillBox(ctx, fade(p.text, 0.4), 756, 638, 110, 10, 5);
    fillBox(ctx, p.accent, 992, 328, 44, 44, 12);
    fillBox(ctx, fade(p.text, 0.6), 992, 400, 130, 12, 6);
    fillBox(ctx, fade(p.text, 0.35), 992, 430, 90, 10, 5);
    fillBox(ctx, p.accent2, 992, 538, 44, 44, 22);
    fillBox(ctx, fade(p.text, 0.6), 992, 610, 110, 12, 6);
    fillBox(ctx, fade(p.text, 0.35), 992, 640, 140, 10, 5);
  },

  editorial(ctx, p, t) {
    nav(ctx, p, t, SERIF);
    fillBox(ctx, fade(p.text, 0.18), MARGIN, 126, W - MARGIN * 2, 2);
    const x = 690;
    const y = 170;
    const w = 490;
    const h = 530;
    const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
    g.addColorStop(0, mix(p.accent2, "#ffffff", 0.12));
    g.addColorStop(1, mix(p.accent, "#000000", 0.28));
    ctx.save();
    box(ctx, x, y, w, h, 4);
    ctx.clip();
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = fade(mix(p.accent, "#ffffff", 0.55), 0.85);
    ctx.beginPath();
    ctx.arc(x + w * 0.66, y + h * 0.3, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = fade(mix(p.accent2, "#000000", 0.35), 0.9);
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.62);
    ctx.bezierCurveTo(x + w * 0.3, y + h * 0.42, x + w * 0.6, y + h * 0.78, x + w, y + h * 0.52);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.fill();
    ctx.fillStyle = fade(mix(p.accent, "#000000", 0.5), 0.9);
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.84);
    ctx.bezierCurveTo(x + w * 0.35, y + h * 0.66, x + w * 0.7, y + h * 0.98, x + w, y + h * 0.76);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.fill();
    ctx.restore();
    fillBox(ctx, p.accent, MARGIN, 190, 54, 4);
    fillBox(ctx, fade(p.muted, 0.7), MARGIN + 70, 187, 130, 10, 5);
    const bottom = headline(ctx, t, { x: MARGIN, top: 232, maxW: 540, size: 98, min: 56, lines: 3, family: SERIF, weight: 500, leading: 1.06, track: -0.01, fill: p.text });
    copy(ctx, p.muted, MARGIN, bottom + 26, [440, 470, 300]);
    fillBox(ctx, p.text, MARGIN, 648, 170, 12, 6);
    fillBox(ctx, p.accent, MARGIN, 678, 170, 4);
  },

  poster(ctx, p, t) {
    fillBox(ctx, p.accent, MARGIN, 66, 30, 30, 0);
    const cx = W - MARGIN - 190;
    fillBox(ctx, p.text, cx + 8, 68, 190, 58);
    fillBox(ctx, p.accent, cx, 60, 190, 58);
    fillBox(ctx, onColor(p.accent), cx + 30, 84, 130, 10);
    ctx.fillStyle = p.accent2;
    ctx.beginPath();
    ctx.arc(1050, 520, 104, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.bg;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(1004, 520);
    ctx.lineTo(1096, 520);
    ctx.moveTo(1050, 474);
    ctx.lineTo(1050, 566);
    ctx.stroke();
    headline(ctx, t.toUpperCase(), { x: MARGIN - 6, top: 150, maxW: W - MARGIN * 2, size: 214, min: 104, lines: 3, family: IMPACT, weight: 900, leading: 0.92, fill: p.text });
    ctx.save();
    ctx.translate(W / 2, 668);
    ctx.rotate((-3 * Math.PI) / 180);
    ctx.fillStyle = p.accent;
    ctx.fillRect(-W, -46, W * 2, 92);
    ctx.font = `900 50px ${IMPACT}`;
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    const unit = `${t.toUpperCase()}  •  `;
    const step = Math.max(ctx.measureText(unit).width, 40);
    for (let x = -W; x < W; x += step) ctx.fillText(unit, x, 4);
    ctx.restore();
  },

  folio(ctx, p, t) {
    nav(ctx, p, t, SANS);
    headline(ctx, t, { x: MARGIN, top: 164, maxW: 760, size: 96, min: 54, lines: 2, family: SANS, weight: 500, track: -0.04, fill: p.text });
    copy(ctx, p.muted, 930, 196, [250, 190, 220], 10, 14);
    const cols = [[230, 220], [150, 300], [280, 170]];
    const gap = 28;
    const cw = (W - MARGIN * 2 - gap * 2) / 3;
    let n = 0;
    cols.forEach((heights, c) => {
      let y = 410;
      heights.forEach((h) => {
        const x = MARGIN + c * (cw + gap);
        const tone = n % 2 === 0 ? mix(p.accent, p.surface, 0.42) : mix(p.text, p.surface, 0.84);
        fillBox(ctx, tone, x, y, cw, h, 10);
        if (n % 3 === 0) {
          fillBox(ctx, fade(p.text, 0.82), x + 20, y + h - 44, 110, 24, 12);
          fillBox(ctx, p.bg, x + 34, y + h - 36, 82, 8, 4);
        }
        if (n === 1) {
          ctx.fillStyle = fade(p.accent, 0.9);
          ctx.beginPath();
          ctx.arc(x + cw / 2, y + h / 2, 46, 0, Math.PI * 2);
          ctx.fill();
        }
        y += h + gap;
        n++;
      });
    });
  },

  commerce(ctx, p, t) {
    nav(ctx, p, t, SANS, 2);
    ctx.strokeStyle = p.text;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W - MARGIN - 330, 81, 15, 0, Math.PI * 2);
    ctx.stroke();
    const bottom = headline(ctx, t, { x: MARGIN, top: 156, maxW: 700, size: 90, min: 52, lines: 2, family: SANS, weight: 800, track: -0.03, fill: p.text });
    pill(ctx, p.accent, onColor(p.accent), MARGIN, Math.min(bottom + 18, 372), 212, 56, 28);
    copy(ctx, p.muted, 850, 200, [300, 250, 280], 10, 14);
    const gap = 30;
    const cw = (W - MARGIN * 2 - gap * 2) / 3;
    for (let i = 0; i < 3; i++) {
      const x = MARGIN + i * (cw + gap);
      const y = 452;
      ctx.shadowColor = "rgba(0,0,0,0.12)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 10;
      fillBox(ctx, p.surface, x, y, cw, 268, 16);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      fillBox(ctx, mix(p.accent, p.bg, 0.8), x + 16, y + 16, cw - 32, 162, 10);
      ctx.fillStyle = i === 1 ? p.accent2 : p.accent;
      ctx.beginPath();
      if (i === 0) ctx.arc(x + cw / 2, y + 97, 48, 0, Math.PI * 2);
      else if (i === 1) box(ctx, x + cw / 2 - 44, y + 53, 88, 88, 18);
      else ctx.ellipse(x + cw / 2, y + 97, 62, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      fillBox(ctx, fade(p.text, 0.75), x + 16, y + 200, 150, 12, 6);
      fillBox(ctx, p.accent2, x + 16, y + 228, 70, 12, 6);
      fillBox(ctx, p.accent, x + cw - 56, y + 200, 40, 40, 20);
    }
  },

  topo(ctx, p, t) {
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = fade(p.accent, 0.55 - i * 0.055);
      ctx.beginPath();
      ctx.ellipse(900, 460, 96 + i * 88, 60 + i * 56, ((-12 + i * 3) * Math.PI) / 180, 0, Math.PI * 2);
      ctx.stroke();
    }
    fillBox(ctx, p.accent2, 884, 444, 32, 32, 16);
    nav(ctx, p, t, SERIF);
    const bottom = headline(ctx, t, { x: MARGIN, top: 220, maxW: 600, size: 104, min: 58, lines: 3, family: SERIF, weight: 600, leading: 1.05, fill: p.text });
    copy(ctx, p.muted, MARGIN, bottom + 24, [430, 340]);
    pill(ctx, p.accent, onColor(p.accent), MARGIN, 600);
  },

  terminal(ctx, p, t) {
    ctx.fillStyle = fade(p.accent, 0.06);
    for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
    glow(ctx, p.accent, 400, 360, 620, 0.1);
    fillBox(ctx, p.accent, MARGIN, 70, 22, 22);
    label(ctx, "~/site", MARGIN + 38, 82, `600 24px ${MONO}`, p.muted);
    for (let i = 0; i < 3; i++) fillBox(ctx, fade(p.muted, 0.7), W - MARGIN - 86 - i * 122, 76, 86, 10);
    const bottom = headline(ctx, t.toUpperCase(), {
      x: MARGIN, top: 220, maxW: W - MARGIN * 2 - 120, size: 82, min: 46, lines: 3, family: MONO, weight: 600, leading: 1.12,
      fill: p.accent, shadow: { color: p.accent, blur: 26 }, prefix: { text: "$ ", fill: p.muted }, suffix: { text: "_", fill: p.accent },
    });
    const rows = [320, 420, 260];
    rows.forEach((w, i) => {
      const y = Math.min(bottom + 40, 520) + i * 44;
      label(ctx, "[ok]", MARGIN, y, `600 26px ${MONO}`, i === 2 ? p.accent2 : p.accent);
      fillBox(ctx, fade(p.muted, 0.6), MARGIN + 90, y - 6, w, 12);
    });
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(W - MARGIN - 250, 620, 250, 64);
    label(ctx, ">", W - MARGIN - 222, 652, `600 28px ${MONO}`, p.accent);
    fillBox(ctx, p.accent, W - MARGIN - 186, 646, 130, 12);
  },

  cosmos(ctx, p, t) {
    for (let i = 0; i < 120; i++) {
      const x = (i * 397) % W;
      const y = (i * 613) % H;
      ctx.fillStyle = `rgba(255,255,255,${0.35 + (i % 3) * 0.2})`;
      ctx.beginPath();
      ctx.arc(x, y, i % 7 === 0 ? 3 : 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    const cx = 930;
    const cy = 430;
    glow(ctx, p.accent, cx, cy, 420, 0.3);
    const g = ctx.createRadialGradient(cx - 50, cy - 60, 10, cx, cy, 150);
    g.addColorStop(0, mix(p.accent, "#ffffff", 0.35));
    g.addColorStop(1, mix(p.accent, p.bg, 0.78));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 150, 0, Math.PI * 2);
    ctx.fill();
    ctx.setLineDash([6, 14]);
    ctx.lineCap = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = fade(p.accent, 0.65);
    ctx.beginPath();
    ctx.arc(cx, cy, 250, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = fade(p.accent2, 0.7);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 250, 86, -0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    glow(ctx, p.accent2, cx - 232, cy + 78, 44, 0.8);
    fillBox(ctx, p.accent2, cx - 246, cy + 64, 28, 28, 14);
    nav(ctx, p, t, SANS);
    const tg = ctx.createLinearGradient(MARGIN, 0, MARGIN + 600, 0);
    tg.addColorStop(0, p.text);
    tg.addColorStop(1, p.accent);
    const bottom = headline(ctx, t, { x: MARGIN, top: 220, maxW: 560, size: 100, min: 56, lines: 3, family: SANS, weight: 700, track: 0.01, fill: tg });
    copy(ctx, p.muted, MARGIN, bottom + 24, [400, 320]);
    pill(ctx, p.accent, onColor(p.accent), MARGIN, 600);
  },
};

const cache = new Map<string, string>();

/** A data: URL picture of this look, or null when this browser cannot draw it. */
export function lookImage(d: Direction, title: string, palette: Palette): string | null {
  const key = `${d.id}|${title}|${Object.values(palette).join(",")}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, W, H);
    PAINT[d.preview](ctx, palette, title.trim() || d.name);
    const url = canvas.toDataURL("image/jpeg", 0.9);
    if (cache.size >= 36) cache.delete(cache.keys().next().value!);
    cache.set(key, url);
    return url;
  } catch {
    return null;
  }
}

let fonts: Promise<void> | null = null;
let fontsDone = false;

/** Resolves once the app fonts can be drawn on a canvas (or after 2s, so a slow font never blocks the looks). */
function loadFonts(): Promise<void> {
  fonts ??= (async () => {
    try {
      const wanted = ['800 100px "Bricolage Grotesque Variable"', '500 100px "Bricolage Grotesque Variable"', '600 60px "JetBrains Mono"'];
      await Promise.race([
        Promise.all(wanted.map((f) => document.fonts.load(f))).then(() => document.fonts.ready),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
    } catch { /* draw with fallbacks */ }
    fontsDone = true;
  })();
  return fonts;
}

export function useLookFonts(): boolean {
  const [ready, setReady] = useState(fontsDone);
  useEffect(() => {
    if (ready) return;
    let on = true;
    loadFonts().then(() => { if (on) setReady(true); });
    return () => { on = false; };
  }, [ready]);
  return ready;
}

let gl2: boolean | null = null;

export function hasWebGL2(): boolean {
  if (gl2 !== null) return gl2;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl2 = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    gl2 = false;
  }
  return gl2;
}

