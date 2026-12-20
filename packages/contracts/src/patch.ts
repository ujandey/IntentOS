import { z } from "zod";
import { digestSpec, parseSiteSpec, type SiteSpec } from "./sitespec";

export const PATCHABLE_PATHS = [
  "primaryAction.label",
  "primaryAction.showLabel",
  "primaryAction.icon",
  "primaryAction.placement",
  "primaryAction.minTargetPx",
  "primaryAction.feedback",
  "tokens.motion",
  "tokens.contrast",
  "tokens.density",
  "tokens.typeScale",
  "tokens.baseSizePx",
  "tokens.radiusPx",
  "tokens.typePair",
  "tokens.palette.accent",
  "tokens.palette.accentInk",
  "layout",
] as const;
export const PatchPathSchema = z.enum(PATCHABLE_PATHS);
export type PatchPath = z.infer<typeof PatchPathSchema>;

export const PatchOpSchema = z.strictObject({
  path: PatchPathSchema,
  value: z.union([z.string().max(48), z.number(), z.boolean()]),
});
export type PatchOp = z.infer<typeof PatchOpSchema>;

export const PatchSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  baseRevision: z.number().int().nonnegative(),
  baseDigest: z.string().regex(/^[0-9a-f]{64}$/),
  ops: z.array(PatchOpSchema).min(1).max(4),
  rationale: z.string().max(400),
});
export type Patch = z.infer<typeof PatchSchema>;

function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[keys[keys.length - 1]!] = value;
}

export function readPath(spec: SiteSpec, path: PatchPath): unknown {
  return getPath(spec as unknown as Record<string, unknown>, path);
}

export type ApplyResult = { ok: true; spec: SiteSpec; changedPaths: PatchPath[] } | { ok: false; reason: string };

export async function applyPatch(spec: SiteSpec, patch: Patch): Promise<ApplyResult> {
  const p = PatchSchema.safeParse(patch);
  if (!p.success) return { ok: false, reason: "patch failed schema validation" };
  if (patch.baseRevision !== spec.revision) return { ok: false, reason: `stale patch: base revision ${patch.baseRevision}, current ${spec.revision}` };
  if (patch.baseDigest !== (await digestSpec(spec))) return { ok: false, reason: "stale patch: base digest does not match" };
  const locked = patch.ops.find((op) => spec.locked.some((l) => op.path === l || op.path.startsWith(`${l}.`)));
  if (locked) return { ok: false, reason: `path ${locked.path} is locked by the user` };
  const draft = structuredClone(spec) as unknown as Record<string, unknown>;
  const changed: PatchPath[] = [];
  for (const op of patch.ops) {
    if (getPath(draft, op.path) !== op.value) changed.push(op.path);
    setPath(draft, op.path, op.value);
  }
  draft.revision = spec.revision + 1;
  const parsed = parseSiteSpec(draft);
  if (!parsed.ok) return { ok: false, reason: `patched spec is invalid: ${parsed.issues.join("; ")}` };
  return { ok: true, spec: parsed.spec, changedPaths: changed };
}

export function diffPaths(a: SiteSpec, b: SiteSpec): PatchPath[] {
  return PATCHABLE_PATHS.filter((p) => readPath(a, p) !== readPath(b, p));
}

