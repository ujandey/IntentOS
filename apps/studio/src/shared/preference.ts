import type { Layout, SiteSpec } from "@intentos/contracts";
import { contrastRatio } from "./color";

export const PREF_DIMS = ["layout", "density", "motion", "type", "contrast"] as const;
export type PrefDim = (typeof PREF_DIMS)[number];
export type FeatureVector = Record<PrefDim, number>;

export interface PreferenceModel {
  weights: FeatureVector;
  updates: number;
}

const LAYOUT_BOLDNESS: Record<Layout, number> = { poster: 1, scoreboard: 0.6, newspaper: 0.1, shelf: 0.4, menu: 0.1, lookbook: 0.9, editorial: 0.3, stack: 0.2, split: 0.7 };
const MOTION: Record<SiteSpec["tokens"]["motion"], number> = { none: 0, subtle: 0.5, lively: 1 };

export function emptyModel(): PreferenceModel {
  return { weights: { layout: 0, density: 0, motion: 0, type: 0, contrast: 0 }, updates: 0 };
}

export function features(spec: SiteSpec): FeatureVector {
  const t = spec.tokens;
  return {
    layout: LAYOUT_BOLDNESS[spec.layout],
    density: t.density,
    motion: MOTION[t.motion],
    type: (t.typeScale - 1.1) / 0.5,
    contrast: Math.min(1, (contrastRatio(t.palette.bg, t.palette.ink) - 1) / 20),
  };
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function score(model: PreferenceModel, f: FeatureVector): number {
  return sigmoid(PREF_DIMS.reduce((s, d) => s + model.weights[d] * f[d], 0));
}

export function updatePairwise(
  model: PreferenceModel,
  chosen: FeatureVector,
  rejected: FeatureVector,
  compared: readonly PrefDim[] = PREF_DIMS,
  opts: { lr?: number; l2?: number } = {},
): PreferenceModel {
  const lr = opts.lr ?? 0.5;
  const l2 = opts.l2 ?? 0.05;
  const dims = compared.filter((d) => Math.abs(chosen[d] - rejected[d]) > 1e-6);
  if (dims.length === 0) return model;
  const margin = dims.reduce((s, d) => s + model.weights[d] * (chosen[d] - rejected[d]), 0);
  const g = 1 - sigmoid(margin);
  const weights = { ...model.weights };
  for (const d of dims) weights[d] = weights[d] + lr * (g * (chosen[d] - rejected[d]) - l2 * weights[d]);
  return { weights, updates: model.updates + 1 };
}

export const MIN_COMPARISONS = 2;
const LEAN_THRESHOLD = 0.05;
const LEAN: Record<PrefDim, [string, string]> = {
  layout: ["bolder layouts", "quieter layouts"],
  density: ["tighter spacing", "roomier spacing"],
  motion: ["more motion", "less motion"],
  type: ["bigger headings", "smaller headings"],
  contrast: ["stronger contrast", "softer contrast"],
};

export interface Suggestion {
  id: string;
  pinned: boolean;
  note: string | null;
}

export interface SuggestionOrder {
  learned: boolean;
  order: Suggestion[];
  why: string;
}

export function leanings(model: PreferenceModel): string[] {
  return PREF_DIMS.filter((d) => Math.abs(model.weights[d]) >= LEAN_THRESHOLD)
    .sort((a, b) => Math.abs(model.weights[b]) - Math.abs(model.weights[a]))
    .slice(0, 2)
    .map((d) => LEAN[d][model.weights[d] > 0 ? 0 : 1]);
}

export function suggestOrder(model: PreferenceModel, items: { id: string; features: FeatureVector }[], pinnedId: string | null): SuggestionOrder {
  const pinned = items.filter((i) => i.id === pinnedId);
  const rest = items.filter((i) => i.id !== pinnedId);
  const keep = (why: string): SuggestionOrder => ({ learned: false, why, order: [...pinned.map((i) => ({ id: i.id, pinned: true, note: "Your pick" })), ...rest.map((i) => ({ id: i.id, pinned: false, note: null }))] });
  const n = model.updates;
  if (n < MIN_COMPARISONS) return keep(`Shown in the order they were made. Ordering by your taste starts after ${MIN_COMPARISONS} comparisons; you have made ${n}.`);
  const lean = leanings(model);
  if (lean.length === 0) return keep(`Shown in the order they were made. Your ${n} comparisons so far do not point one way.`);
  const scored = rest.map((i, idx) => ({ i, idx, s: score(model, i.features) })).sort((a, b) => b.s - a.s || a.idx - b.idx);
  if (scored.length > 1 && scored.every((x) => Math.abs(x.s - scored[0]!.s) < 1e-9)) return keep(`Shown in the order they were made. What you picked so far does not separate these directions.`);
  const order: Suggestion[] = [
    ...pinned.map((i) => ({ id: i.id, pinned: true, note: "Your pick" })),
    ...scored.map((x, k) => ({ id: x.i.id, pinned: false, note: k === 0 ? "Closest to what you picked so far" : k === scored.length - 1 && scored.length > 1 ? "Furthest from what you picked so far" : null })),
  ];
  return {
    learned: true,
    order,
    why: `Ordered by ${n} comparisons you made: you leaned toward ${lean.join(" and ")}.${pinned.length ? " Your current pick stays first." : ""} This is a guess from a few choices, not a measurement, and it never changes what you picked.`,
  };
}

