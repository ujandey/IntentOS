import { parseSiteSpec, type SiteSpec } from "@intentos/contracts";

export type Scalar = string | number | boolean | null;

export interface EditOp {
  path: string;
  value: Scalar;
}

export interface FieldChange {
  path: string;
  before: Scalar;
  after: Scalar;
}

const EDITABLE: RegExp[] = [
  /^title$/,
  /^tagline$/,
  /^layout$/,
  /^tokens\.(typeScale|baseSizePx|density|radiusPx|motion|imagery|contrast|typePair)$/,
  /^tokens\.palette\.(bg|surface|ink|muted|accent|accentInk)$/,
  /^primaryAction\.(label|showLabel|icon|placement|minTargetPx|feedback)$/,
  /^content\.event\.(name|venue|dateText|organiser)$/,
  /^content\.fixtures\.\d{1,2}\.(round|category|a|b|time|court)$/,
  /^content\.shop\.(name|blurb)$/,
  /^content\.items\.\d{1,2}\.(name|price|blurb)$/,
  /^content\.sections\.\d{1,2}\.(heading|body)$/,
  /^content\.sample$/,
];

export function isEditablePath(path: string): boolean {
  return path.length <= 64 && EDITABLE.some((r) => r.test(path));
}

export function getField(spec: SiteSpec, path: string): Scalar | undefined {
  let o: unknown = spec;
  for (const k of path.split(".")) {
    if (o === null || typeof o !== "object") return undefined;
    o = (o as Record<string, unknown>)[k];
  }
  if (o === null || ["string", "number", "boolean"].includes(typeof o)) return o as Scalar;
  return undefined;
}

function setField(root: Record<string, unknown>, path: string, value: Scalar): boolean {
  const keys = path.split(".");
  let o: unknown = root;
  for (const k of keys.slice(0, -1)) {
    if (o === null || typeof o !== "object") return false;
    o = (o as Record<string, unknown>)[k];
  }
  if (o === null || typeof o !== "object") return false;
  const last = keys[keys.length - 1]!;
  if (!Object.prototype.hasOwnProperty.call(o, last)) return false;
  (o as Record<string, unknown>)[last] = value;
  return true;
}

export type ApplyOpsResult = { ok: true; spec: SiteSpec; changes: FieldChange[] } | { ok: false; reason: string };

export function applyOps(spec: SiteSpec, ops: EditOp[]): ApplyOpsResult {
  if (ops.length === 0 || ops.length > 40) return { ok: false, reason: "between 1 and 40 edits per request" };
  const draft = structuredClone(spec) as unknown as Record<string, unknown>;
  const changes: FieldChange[] = [];
  for (const op of ops) {
    if (!isEditablePath(op.path)) return { ok: false, reason: `field ${op.path} cannot be edited` };
    const before = getField(spec, op.path);
    if (before === undefined) return { ok: false, reason: `field ${op.path} does not exist` };
    if (!setField(draft, op.path, op.value)) return { ok: false, reason: `field ${op.path} does not exist` };
    const prior = changes.findIndex((c) => c.path === op.path);
    if (prior >= 0) changes[prior] = { path: op.path, before: changes[prior]!.before, after: op.value };
    else changes.push({ path: op.path, before, after: op.value });
  }
  const parsed = parseSiteSpec(draft);
  if (!parsed.ok) return { ok: false, reason: parsed.issues.slice(0, 3).join("; ") };
  return { ok: true, spec: parsed.spec, changes: changes.filter((c) => c.before !== c.after) };
}

export function diffFields(a: SiteSpec, b: SiteSpec): FieldChange[] {
  const out: FieldChange[] = [];
  const walk = (x: unknown, y: unknown, path: string) => {
    if (x !== null && y !== null && typeof x === "object" && typeof y === "object") {
      const keys = new Set([...Object.keys(x as object), ...Object.keys(y as object)]);
      for (const k of keys) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
      return;
    }
    if (x !== y) out.push({ path, before: (x ?? null) as Scalar, after: (y ?? null) as Scalar });
  };
  walk(a, b, "");
  return out.filter((c) => c.path !== "revision");
}

export type FieldGroup = "spacing" | "typeSize" | "typeface" | "motion" | "palette" | "layout" | "corners" | "contrast" | "action" | "imagery" | "content";

export function fieldGroup(path: string): FieldGroup {
  if (path === "tokens.density") return "spacing";
  if (path === "tokens.typeScale" || path === "tokens.baseSizePx") return "typeSize";
  if (path === "tokens.typePair") return "typeface";
  if (path === "tokens.motion") return "motion";
  if (path.startsWith("tokens.palette.")) return "palette";
  if (path === "layout") return "layout";
  if (path === "tokens.radiusPx") return "corners";
  if (path === "tokens.contrast") return "contrast";
  if (path === "tokens.imagery") return "imagery";
  if (path.startsWith("primaryAction.")) return "action";
  return "content";
}

export const GROUP_LABEL: Record<FieldGroup, string> = {
  spacing: "spacing",
  typeSize: "text size",
  typeface: "typeface",
  motion: "motion",
  palette: "colours",
  layout: "layout",
  corners: "corners",
  contrast: "contrast",
  action: "save button",
  imagery: "imagery",
  content: "words and items",
};

