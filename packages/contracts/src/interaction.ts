import { z } from "zod";
import { filterIds, targetIds, type Goal, type SiteSpec } from "./sitespec";

export const ActionTypeSchema = z.enum(["save", "unsave", "filter_set", "filter_clear", "shortlist_add", "shortlist_remove", "rsvp"]);
export type ActionType = z.infer<typeof ActionTypeSchema>;

export const ActionSchema = z.strictObject({
  type: ActionTypeSchema,
  targetId: z.string().max(48).nullable(),
});
export type Action = z.infer<typeof ActionSchema>;

export interface SiteState {
  saved: string[];
  shortlist: string[];
  activeFilter: string | null;
  rsvp: boolean;
}

export const INITIAL_STATE: SiteState = { saved: [], shortlist: [], activeFilter: null, rsvp: false };

export type ReduceResult = { ok: true; state: SiteState; changed: boolean } | { ok: false; reason: string };

const withId = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);
const withoutId = (list: string[], id: string) => list.filter((x) => x !== id);

export function supportedActions(spec: SiteSpec): ActionType[] {
  switch (spec.domain) {
    case "tournament":
      return ["save", "unsave"];
    case "shop":
      return ["filter_set", "filter_clear", "shortlist_add", "shortlist_remove"];
    case "content":
      return ["rsvp"];
  }
}

export function reduce(spec: SiteSpec, state: SiteState, action: Action): ReduceResult {
  if (!supportedActions(spec).includes(action.type)) return { ok: false, reason: `action ${action.type} is not supported for ${spec.domain}` };
  const targets = targetIds(spec);
  const needsTarget = (): string | null => (action.targetId && targets.includes(action.targetId) ? action.targetId : null);
  let next: SiteState = state;
  switch (action.type) {
    case "save":
    case "unsave":
    case "shortlist_add":
    case "shortlist_remove": {
      const t = needsTarget();
      if (!t) return { ok: false, reason: `unknown target ${action.targetId ?? "(none)"}` };
      if (action.type === "save") next = { ...state, saved: withId(state.saved, t) };
      if (action.type === "unsave") next = { ...state, saved: withoutId(state.saved, t) };
      if (action.type === "shortlist_add") next = { ...state, shortlist: withId(state.shortlist, t) };
      if (action.type === "shortlist_remove") next = { ...state, shortlist: withoutId(state.shortlist, t) };
      break;
    }
    case "filter_set": {
      if (!action.targetId || !filterIds(spec).includes(action.targetId)) return { ok: false, reason: `unknown filter ${action.targetId ?? "(none)"}` };
      next = { ...state, activeFilter: action.targetId };
      break;
    }
    case "filter_clear":
      next = { ...state, activeFilter: null };
      break;
    case "rsvp":
      next = { ...state, rsvp: true };
      break;
  }
  return { ok: true, state: next, changed: JSON.stringify(next) !== JSON.stringify(state) };
}

export function replay(spec: SiteSpec, actions: Action[], from: SiteState = INITIAL_STATE): { state: SiteState; rejected: number } {
  let state = from;
  let rejected = 0;
  for (const a of actions) {
    const r = reduce(spec, state, a);
    if (r.ok) state = r.state;
    else rejected++;
  }
  return { state, rejected };
}

export function goalMet(goal: Goal, state: SiteState): boolean {
  switch (goal.kind) {
    case "saved":
      return state.saved.includes(goal.targetId);
    case "shortlisted":
      return state.shortlist.includes(goal.targetId);
    case "filtered":
      return state.activeFilter === goal.filterId;
    case "rsvp":
      return state.rsvp;
  }
}

export function visibleItemIds(spec: SiteSpec, state: SiteState): string[] {
  if (spec.content.kind !== "shop") return targetIds(spec);
  const f = spec.content.filters.find((x) => x.id === state.activeFilter);
  if (!f) return spec.content.items.map((i) => i.id);
  return spec.content.items
    .filter((i) => (f.kind === "maxPrice" ? i.price !== null && i.price <= f.value : i.tags.includes(f.value)))
    .map((i) => i.id);
}

