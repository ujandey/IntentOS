import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { GoalSchema, parseSiteSpec, type Goal, type SiteSpec } from "@intentos/contracts";
import type { CheckResult } from "../shared/project";

export const RECORDING_FILE = "recording.json";
export const RECORDED_MD = "RECORDED.md";

export interface Recording {
  format: "intentos.recorded-run.v1";
  recordedAt: string;
  mode: "manual";
  command: string;
  request: string;
  steps: string[];
  goal: Goal | null;
  checks: { pass: number; fail: number; unchecked: number };
  files: Record<string, string>;
}

async function listFiles(root: string, dir = root): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) out.push(...(await listFiles(root, f)));
    else if (e.isFile()) out.push(relative(root, f).split(sep).join("/"));
  }
  return out.sort();
}

export function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function readRecordedRun(dir: string) {
  const root = resolve(dir);
  let recording: Recording;
  let recordedMd: string;
  try {
    recording = JSON.parse(await readFile(join(root, RECORDING_FILE), "utf8")) as Recording;
    recordedMd = await readFile(join(root, RECORDED_MD), "utf8");
  } catch {
    return null;
  }
  if (recording.format !== "intentos.recorded-run.v1" || typeof recording.files !== "object") return null;
  const exportRoot = root;
  const onDisk = (await listFiles(exportRoot).catch(() => [] as string[])).filter((f) => f !== RECORDING_FILE && f !== RECORDED_MD);
  const files: { path: string; bytes: number; matches: boolean }[] = [];
  for (const path of [...new Set([...Object.keys(recording.files), ...onDisk])].sort()) {
    const f = resolve(exportRoot, path);
    if (!f.startsWith(exportRoot + sep)) continue;
    try {
      const st = await lstat(f);
      if (!st.isFile()) throw new Error("not a file");
      const bytes = await readFile(f);
      files.push({ path, bytes: bytes.byteLength, matches: recording.files[path] === sha256(bytes) });
    } catch {
      files.push({ path, bytes: 0, matches: false });
    }
  }
  const readJson = async <T,>(name: string): Promise<T | null> => {
    try {
      return JSON.parse(await readFile(join(exportRoot, name), "utf8")) as T;
    } catch {
      return null;
    }
  };
  const siteRaw = await readJson<unknown>("site.json");
  const site = siteRaw ? parseSiteSpec(siteRaw) : null;
  const checks = (await readJson<{ checks: CheckResult[] }>("checks.json"))?.checks ?? [];
  const receipt = await readJson<Record<string, unknown>>("receipt.json");
  return {
    recordedAt: recording.recordedAt,
    mode: recording.mode,
    command: recording.command,
    request: recording.request,
    steps: recording.steps,
    files,
    unchanged: files.length > 0 && files.every((f) => f.matches),
    spec: site && site.ok ? (site.spec as SiteSpec) : null,
    goal: GoalSchema.safeParse(recording.goal).success ? recording.goal : null,
    checks,
    receipt,
    recordedMd,
  };
}

export type RecordedRun = NonNullable<Awaited<ReturnType<typeof readRecordedRun>>>;

