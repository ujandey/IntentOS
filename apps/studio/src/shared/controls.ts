import type { SiteSpec, TypePair } from "@intentos/contracts";
import type { EditOp } from "./edit";

export type Control =
  | { kind: "range"; path: string; label: string; min: number; max: number; step: number; minLabel: string; maxLabel: string }
  | { kind: "choice"; path: string; label: string; options: { value: string; label: string }[] }
  | { kind: "toggle"; path: string; label: string };

export const TYPE_PAIR_LABEL: Record<TypePair, string> = {
  "grotesk-display": "Poster grotesk",
  "serif-news": "News serif",
  "mono-scoreboard": "Scoreboard mono",
  humanist: "Friendly sans",
  slab: "Slab",
};

export const CONTROLS: Control[] = [
  { kind: "range", path: "tokens.typeScale", label: "Heading size", min: 1.1, max: 1.6, step: 0.05, minLabel: "Smaller", maxLabel: "Bigger" },
  { kind: "range", path: "tokens.baseSizePx", label: "Text size", min: 14, max: 20, step: 1, minLabel: "14", maxLabel: "20" },
  { kind: "range", path: "tokens.density", label: "Spacing", min: 0, max: 1, step: 0.05, minLabel: "Roomy", maxLabel: "Compact" },
  { kind: "range", path: "tokens.radiusPx", label: "Corners", min: 0, max: 24, step: 2, minLabel: "Square", maxLabel: "Round" },
  { kind: "choice", path: "tokens.motion", label: "Motion", options: [{ value: "none", label: "Off" }, { value: "subtle", label: "Subtle" }, { value: "lively", label: "Lively" }] },
  { kind: "choice", path: "tokens.contrast", label: "Contrast", options: [{ value: "standard", label: "Standard" }, { value: "high", label: "High" }] },
  { kind: "choice", path: "tokens.typePair", label: "Typeface", options: Object.entries(TYPE_PAIR_LABEL).map(([value, label]) => ({ value, label })) },
  { kind: "range", path: "primaryAction.minTargetPx", label: "Button size", min: 24, max: 64, step: 4, minLabel: "24 px", maxLabel: "64 px" },
  { kind: "toggle", path: "primaryAction.showLabel", label: "Show button text" },
];

const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100;

export const NUDGES = {
  headingsSmaller: (s: SiteSpec): EditOp[] => [{ path: "tokens.typeScale", value: clamp(s.tokens.typeScale - 0.1, 1.1, 1.6) }],
  headingsBigger: (s: SiteSpec): EditOp[] => [{ path: "tokens.typeScale", value: clamp(s.tokens.typeScale + 0.1, 1.1, 1.6) }],
  spacingUp: (s: SiteSpec): EditOp[] => [{ path: "tokens.density", value: clamp(s.tokens.density - 0.2, 0, 1) }],
  spacingDown: (s: SiteSpec): EditOp[] => [{ path: "tokens.density", value: clamp(s.tokens.density + 0.2, 0, 1) }],
  motionOff: (): EditOp[] => [{ path: "tokens.motion", value: "none" }],
} as const;
export type NudgeId = keyof typeof NUDGES;

