import type { Palette } from "@intentos/contracts";
import { COURT, FEEDER, HIT_RADIUS, RACKET_X, swingProgress, type SimState } from "./sim";

export type CameraPreset = "behind" | "side" | "top";
export const CAMERA_ORDER: CameraPreset[] = ["behind", "side", "top"];

export interface View {
  kind: "3d" | "2d";
  render(state: SimState, dtReal: number): void;
  resize(w: number, h: number, dpr: number): void;
  setCamera(preset: CameraPreset): void;
  meshCount(): number;
  settled(): boolean;
  exportGlb: (() => Promise<ArrayBuffer>) | null;
  dispose(): void;
}

export interface LineRect {
  x: number;
  z: number;
  w: number;
  h: number;
}

export function courtLines(): LineRect[] {
  const { halfLength: hl, halfWidth: hw, singlesHalfWidth: sw, shortService: ss, doublesLongService: dl, line: ln } = COURT;
  const h = ln / 2;
  const along = (z: number): LineRect => ({ x: -hl - h, z: z - h, w: COURT.length + ln, h: ln });
  const across = (x: number): LineRect => ({ x: x - h, z: -hw - h, w: ln, h: COURT.width + ln });
  return [
    along(-hw),
    along(hw),
    along(-sw),
    along(sw),
    across(-hl),
    across(hl),
    across(-hl + dl),
    across(hl - dl),
    across(-ss),
    across(ss),
    { x: -hl - h, z: -h, w: hl - ss + ln, h: ln },
    { x: ss - h, z: -h, w: hl - ss + ln, h: ln },
  ];
}

export function createView2D(canvas: HTMLCanvasElement, palette: Palette, insets: () => { top: number; bottom: number } = () => ({ top: 96, bottom: 140 })): View {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not available");
  let w = 1;
  let h = 1;
  let dpr = 1;
  return {
    kind: "2d",
    render(state) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, w, h);
      const portrait = h > w;
      const { top: topPad, bottom: botPad } = insets();
      const availW = w - 32;
      const availH = Math.max(80, h - topPad - botPad - 24);
      const spanL = COURT.length + 1.2;
      const spanW = COURT.width + 1.2;
      const s = portrait ? Math.min(availW / spanW, availH / spanL) : Math.min(availW / spanL, availH / spanW);
      const cx = w / 2;
      const cy = topPad + 12 + availH / 2;
      const map = (x: number, z: number): [number, number] => (portrait ? [cx + z * s, cy - x * s] : [cx + x * s, cy + z * s]);
      const rect = (x: number, z: number, rw: number, rh: number) => {
        const [ax, ay] = map(x, z);
        const [bx, by] = map(x + rw, z + rh);
        ctx.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
      };
      ctx.fillStyle = palette.accent;
      rect(-COURT.halfLength, -COURT.halfWidth, COURT.length, COURT.width);
      ctx.fillStyle = palette.accentInk;
      for (const l of courtLines()) rect(l.x, l.z, Math.max(l.w, 1.5 / s), Math.max(l.h, 1.5 / s));
      ctx.fillStyle = palette.ink;
      rect(-0.03, -COURT.halfWidth - 0.2, 0.06, COURT.width + 0.4);
      for (const z of [-COURT.halfWidth - 0.2, COURT.halfWidth + 0.2]) {
        const [px, py] = map(0, z);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(3, 0.12 * s), 0, Math.PI * 2);
        ctx.fill();
      }
      const [fx, fy] = map(FEEDER[0] + 0.15, 0);
      ctx.fillStyle = palette.surface;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(fx - 0.2 * s, fy - 0.2 * s, 0.4 * s, 0.4 * s);
      ctx.fill();
      ctx.stroke();
      const c = state.contact?.p ?? [RACKET_X, 1.5, 0];
      const [rx, ry] = map(c[0], c[2]);
      if (state.phase === "incoming" && !state.swung) {
        ctx.strokeStyle = palette.accentInk;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(rx, ry, HIT_RADIUS * s, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const p = swingProgress(state);
      const ang = p === null ? -0.9 : -0.9 + 2.2 * (1 - (1 - p) ** 3);
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(portrait ? ang : ang - Math.PI / 2);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -0.42 * s, 0.1 * s + 4, 0.13 * s + 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -0.28 * s - 4);
      ctx.lineTo(0, 0.18 * s);
      ctx.stroke();
      ctx.restore();
      const [x, y, z] = state.shuttle.p;
      const [sx, sy] = map(x, z);
      ctx.fillStyle = palette.ink;
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(sx, sy, 5 + y * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      const lift = y * s * 0.35;
      const [hx, hy] = portrait ? [sx + lift * 0.4, sy - lift] : [sx + lift * 0.4, sy - lift];
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = "#fbfbf8";
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 7 + y * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(hx, hy, 3 + y * 0.6, 0, Math.PI * 2);
      ctx.fill();
    },
    resize(nw, nh, ndpr) {
      w = nw;
      h = nh;
      dpr = Math.min(2, ndpr);
      canvas.width = Math.round(nw * dpr);
      canvas.height = Math.round(nh * dpr);
    },
    setCamera() {},
    meshCount: () => 0,
    settled: () => true,
    exportGlb: null,
    dispose() {},
  };
}
