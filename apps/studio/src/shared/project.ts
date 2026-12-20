import type { Artifact, Brief, Goal, Receipt, SiteSpec } from "@intentos/contracts";
import type { Candidate } from "./directions";
import { fieldGroup, getField, type EditOp, type FieldChange, type FieldGroup } from "./edit";
import type { PreferenceModel } from "./preference";

export const PROJECT_STATES = ["draft", "interpreting", "choices", "selected", "building", "checking", "ready", "needs-review"] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

export type EditSource = "control" | "content" | "correction" | "mix" | "undo" | "redo" | "restore" | "select" | "model";

export interface HistoryEntry {
  id: string;
  at: string;
  label: string;
  source: EditSource;
  changes: FieldChange[];
}

export interface Snapshot {
  id: string;
  name: string;
  at: string;
  spec: SiteSpec;
}

export interface ModelAttempt {
  n: number;
  purpose: "brief" | "brief-repair" | "edit";
  model: string;
  digest: string | null;
  startedAt: string;
  wallMs: number;
  ok: boolean;
  error: string | null;
  truncated: boolean;
  done_reason: string | null;
  prompt_eval_count: number | null;
  eval_count: number | null;
  load_duration: number | null;
  total_duration: number | null;
  prompt_eval_duration: number | null;
  eval_duration: number | null;
}

export interface Question {
  id: string;
  text: string;
  options: { id: string; label: string }[];
  defaultId: string;
  answer: string | null;
  answeredBy: "user" | "default" | null;
}

export interface PlanSection {
  title: string;
  items: string[];
}

export interface Plan {
  kind: string;
  label: "Plan and files only";
  sections: PlanSection[];
  missingInputs: string[];
}

export interface CheckResult {
  id: string;
  label: string;
  status: "pass" | "fail" | "unchecked";
  detail: string;
  source: string;
}

export interface TestResult {
  at: string;
  goal: string;
  passed: boolean;
  events: number;
  reducerVerified: boolean;
  detail: string;
}

export interface UserRecord {
  request: string;
  feedback: string;
  change: string;
  consent: boolean;
  includeInExport: boolean;
  updatedAt: string;
}

export interface CacheHit {
  operation: string;
  file: string;
  at: string;
}

export interface Project {
  assistance?:import("../../../../shared/advisor").Assistance;
  reviews?:import("../../../../shared/translation").Review[];
  schema: 1;
  id: string;
  version: number;
  name: string;
  createdAt: string;
  updatedAt: string;
  state: ProjectState;
  raw: string;
  brief: Brief | null;
  briefLocks: string[];
  briefNotes: string[];
  questions: Question[];
  directions: Candidate[];
  selectedId: string | null;
  spec: SiteSpec | null;
  goal: Goal | null;
  verified: SiteSpec | null;
  history: { past: HistoryEntry[]; future: HistoryEntry[] };
  snapshots: Snapshot[];
  preference: PreferenceModel;
  ledger: { modelRequests: number; attempts: ModelAttempt[]; receipts: Receipt[]; leftDevice: string[]; cacheHits?: CacheHit[] };
  checks: CheckResult[];
  lastTest: TestResult | null;
  plan: Plan | null;
  assets: { key: string; file: string; artifact: Artifact }[];
  lastError: string | null;
  userRecord?: UserRecord | null;
}

export const HISTORY_CAP = 200;

export function revertOps(entry: HistoryEntry, spec: SiteSpec, which: "before" | "after", filter?: (c: FieldChange) => boolean): EditOp[] {
  return entry.changes.filter((c) => (filter ? filter(c) : true)).filter((c) => getField(spec, c.path) !== undefined).map((c) => ({ path: c.path, value: c[which] }));
}

export function lastEntryForGroup(past: HistoryEntry[], group: FieldGroup): HistoryEntry | null {
  for (let i = past.length - 1; i >= 0; i--) {
    const e = past[i]!;
    if (e.source === "select") continue;
    if (e.changes.some((c) => fieldGroup(c.path) === group)) return e;
  }
  return null;
}

export function groupUndoOps(past: HistoryEntry[], spec: SiteSpec, group: FieldGroup): EditOp[] {
  const entry = lastEntryForGroup(past, group);
  if (!entry) return [];
  return revertOps(entry, spec, "before", (c) => fieldGroup(c.path) === group && getField(spec, c.path) === c.after);
}

export function recentGroups(past: HistoryEntry[], limit = 2): FieldGroup[] {
  const out: FieldGroup[] = [];
  for (let i = past.length - 1; i >= 0 && out.length < limit; i--) {
    const e = past[i]!;
    if (e.source === "select" || e.source === "undo" || e.source === "correction") continue;
    for (const c of e.changes) {
      const g = fieldGroup(c.path);
      if (!out.includes(g) && out.length < limit) out.push(g);
    }
  }
  return out;
}

