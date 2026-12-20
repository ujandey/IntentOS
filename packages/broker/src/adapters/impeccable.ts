import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { findInstalledPackage } from "../pkg";
import path from "node:path";
import type { Adapter, Artifact } from "@intentos/contracts";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, storeOutput, unavailable } from "./common";

export const IMPECCABLE_VERSION = "4.13.16";
const SCANNABLE = new Set(["text/html", "text/css"]);

export interface SlopFinding {
  rule: string;
  name: string;
  severity: string;
  category: string;
  file: string;
  line: number;
  snippet: string;
  description: string;
}

export interface SlopReport {
  detector: string;
  status: "clean" | "findings";
  total: number;
  top: SlopFinding[];
  rulesAvailable: number;
  autoApplied: false;
}

export interface ImpeccableOptions {
  binaryPath?: string | null;
}

interface Located {
  bin: string;
  engine: string;
}

async function locate(override: string | null | undefined): Promise<Located | string> {
  try {
    const pkg = findInstalledPackage("impeccable");
    if (!pkg) return "impeccable is not installed";
    if (pkg.json.version !== IMPECCABLE_VERSION) return `impeccable ${pkg.json.version} installed, ${IMPECCABLE_VERSION} required`;
    const os = { darwin: "darwin", linux: "linux", win32: "windows" }[process.platform as string] ?? process.platform;
    const target = `${os}-${process.arch}`;
    const engine = (pkg.json.optionalDependencies?.[`@impeccable/cli-${target}`] ?? "").replace(/^[^\d]*/, "");
    let bin = override;
    if (bin === undefined) {
      const platformPkg = findInstalledPackage(`@impeccable/cli-${target}`, pkg.dir);
      if (!platformPkg) return `impeccable engine for ${target} is not installed`;
      bin = path.join(platformPkg.dir, "bin", os === "windows" ? "impeccable.exe" : "impeccable");
    }
    if (!bin) return "impeccable engine binary not configured";
    const manifestText = await readFile(path.join(pkg.dir, "skill", "scripts", "engine-checksums.txt"), "utf8");
    const expected = manifestText.split("\n").map((l) => l.trim().split(/\s+/)).find((p) => p[0] === engine && p[1] === `impeccable-${target}${os === "windows" ? ".exe" : ""}`)?.[2];
    if (!expected) return `no published checksum for engine ${engine} ${target}`;
    const actual = createHash("sha256").update(await readFile(bin)).digest("hex");
    if (actual !== expected) return "engine binary does not match the published checksum";
    return { bin, engine };
  } catch (err) {
    return `impeccable is not installed (${(err as Error).message.split("\n")[0]})`;
  }
}

function run(bin: string, args: string[], home: string, signal: AbortSignal): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        signal,
        timeout: 60_000,
        maxBuffer: 8 * 1024 * 1024,
        shell: false,
        windowsHide: true,
        env: { HOME: home, IMPECCABLE_HOME: path.join(home, ".impeccable"), IMPECCABLE_OFFLINE: "1", DO_NOT_TRACK: "1", PATH: "/usr/bin:/bin", NO_COLOR: "1" },
      },
      (err, stdout, stderr) => {
        if (err && signal.aborted) return reject(err);
        const code = err ? (typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : -1) : 0;
        resolve({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

const SEVERITY_RANK: Record<string, number> = { error: 0, warning: 1, advisory: 2, info: 3 };

export function topFindings(all: SlopFinding[], n = 3): SlopFinding[] {
  const seen = new Set<string>();
  const ranked = [...all].sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) || Number(b.line > 0) - Number(a.line > 0) || a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule));
  const out: SlopFinding[] = [];
  for (const f of ranked) {
    if (seen.has(f.rule)) continue;
    seen.add(f.rule);
    out.push(f);
    if (out.length === n) break;
  }
  return out;
}

export function impeccableAdapter(ctx: AdapterContext, opts: ImpeccableOptions = {}): RegisteredAdapter {
  const m = manifest({
    id: "detect-slop.impeccable",
    provider: "impeccable",
    version: IMPECCABLE_VERSION,
    operations: ["design.detect_slop"],
    inputTypes: ["text/html", "text/css"],
    outputTypes: ["application/json"],
    transport: "local_worker",
    platforms: ["darwin", "linux", "win32"],
    license: "original",
    attribution: "Checked with impeccable 4.13.16 (Apache-2.0)",
    timeoutMs: 60_000,
  });
  let rulesCount = 0;
  const controllers = new Map<string, AbortController>();
  const home = () => ctx.store.owned("impeccable-home");
  const adapter: Adapter = {
    manifest: m,
    async probe(signal) {
      const loc = await locate(opts.binaryPath);
      if (typeof loc === "string") return unavailable(loc, "Design checks show as unchecked; nothing else is affected.");
      const h = await home();
      await mkdir(h, { recursive: true });
      const r = await run(loc.bin, ["detect", "--list-rules", "--json"], h, signal);
      if (r.code !== 0) return unavailable(`impeccable --list-rules exited ${r.code}`);
      const rules = JSON.parse(r.stdout) as { id: string }[];
      rulesCount = rules.length;
      return available(`impeccable ${IMPECCABLE_VERSION} engine ${loc.engine}, ${rules.length} rules, offline`);
    },
    estimate: async () => m.price,
    async execute(req, inputs, outer) {
      const t0 = performance.now();
      const loc = await locate(opts.binaryPath);
      if (typeof loc === "string") return failure(`detector unavailable: ${loc}`, 0, false);
      const controller = new AbortController();
      controllers.set(req.id, controller);
      const signal = AbortSignal.any([outer, controller.signal]);
      const scan = await ctx.store.workDir(`scan-${req.id}`);
      try {
        const files: Artifact[] = inputs.filter((a) => SCANNABLE.has(a.mediaType));
        if (files.length === 0) return failure("nothing to scan: supply HTML or CSS", 0, false);
        for (const [i, a] of files.entries()) {
          const name = a.mediaType === "text/css" ? `styles-${i}.css` : i === 0 ? "index.html" : `page-${i}.html`;
          await writeFile(path.join(scan, name), (await ctx.store.bytes(a.id)) ?? new Uint8Array());
        }
        const h = await home();
        await mkdir(h, { recursive: true });
        const r = await run(loc.bin, ["detect", "--json", scan], h, signal);
        if (r.code !== 0 && r.code !== 2) return failure(`detector failed (exit ${r.code}): ${r.stderr.trim().slice(0, 300) || "no output"}`, performance.now() - t0, false);
        let raw: { antipattern: string; name: string; severity: string; category: string; file: string; line: number; snippet: string; description: string; advisory?: boolean }[];
        try {
          raw = JSON.parse(r.stdout);
        } catch {
          return failure(`detector exit ${r.code} without parseable JSON`, performance.now() - t0, false);
        }
        if (r.code === 0 && raw.some((f) => f.advisory !== true)) return failure("detector reported non-advisory findings with a clean exit code", performance.now() - t0, false);
        if (r.code === 2 && raw.length === 0) return failure("detector exit code 2 but no findings parsed", performance.now() - t0, false);
        const realScan = await realpath(scan);
        const all: SlopFinding[] = raw.map((f) => ({
          rule: f.antipattern,
          name: f.name,
          severity: f.severity,
          category: f.category,
          file: path.relative(realScan, f.file).split(path.sep).join("/") || f.file,
          line: f.line,
          snippet: f.snippet,
          description: f.description,
        }));
        const report: SlopReport = { detector: `impeccable ${IMPECCABLE_VERSION}`, status: all.length ? "findings" : "clean", total: all.length, top: topFindings(all), rulesAvailable: rulesCount, autoApplied: false };
        const art = await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(JSON.stringify(report)), "application/json");
        return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations: ["Findings are suggestions; nothing was changed automatically. Intentional stylistic choices can be kept."] };
      } finally {
        controllers.delete(req.id);
        await ctx.store.removeWorkDir(scan).catch(() => undefined);
      }
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const r = JSON.parse(new TextDecoder().decode((await ctx.store.bytes(result.artifacts[0]!.id)) ?? new Uint8Array())) as SlopReport;
      const problems: string[] = [];
      if (r.status === "findings" && r.top.length === 0) problems.push("findings status with no findings");
      if (r.top.length > 3) problems.push("more than three top findings");
      return { ok: problems.length === 0, problems };
    },
    async cancel(id) {
      controllers.get(id)?.abort(new Error("cancelled"));
    },
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}

