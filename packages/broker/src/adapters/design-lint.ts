import { execFile } from "node:child_process";
import { access, writeFile } from "node:fs/promises";
import { findInstalledPackage } from "../pkg";
import path from "node:path";
import type { Adapter, Artifact, CapabilityRequest } from "@intentos/contracts";
import { designMd, nativeTokens, type DesignDoc } from "../design-md";
import { auditPalette, hueDegrees } from "../contrast";
import { paletteFrom } from "../palette";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, noopCancel, num, storeOutput, str, unavailable } from "./common";

export const DESIGN_MD_VERSION = "0.5.0";
export const DTCG_MIME = "application/design-tokens+json";

export interface LintFinding {
  severity: "error" | "warning" | "info";
  path?: string;
  message: string;
  rule?: string;
}

export interface LintReport {
  tool: string;
  status: "pass" | "fail";
  summary: { errors: number; warnings: number; infos: number };
  findings: LintFinding[];
  dtcgExported: boolean;
}

function resolveCli(): string | null {
  const pkg = findInstalledPackage("@google/design.md");
  if (!pkg || pkg.json.version !== DESIGN_MD_VERSION || typeof pkg.json.bin !== "object" || !pkg.json.bin["design.md"]) return null;
  return path.join(pkg.dir, pkg.json.bin["design.md"]);
}

function runNode(entry: string, args: string[], signal: AbortSignal): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [entry, ...args], { signal, timeout: 20_000, maxBuffer: 4 * 1024 * 1024, env: { PATH: "/usr/bin:/bin", NO_COLOR: "1" }, shell: false }, (err, stdout, stderr) => {
      if (err && signal.aborted) return reject(err);
      const code = err ? (typeof (err as { code?: unknown }).code === "number" ? ((err as { code: number }).code) : -1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export function docFromRequest(req: CapabilityRequest): DesignDoc {
  return {
    name: str(req, "name", "Project design"),
    description: str(req, "description", "Design tokens for this project."),
    palette: paletteFrom(req),
    fontDisplay: str(req, "fontDisplay", "Archivo"),
    fontBody: str(req, "fontBody", "Source Sans 3"),
    baseSizePx: num(req, "baseSizePx", 16),
    typeScale: num(req, "typeScale", 1.3),
    radiusPx: num(req, "radiusPx", 6),
    spacingPx: num(req, "spacingPx", 16),
    rationale: str(req, "rationale", "").split("|").map((s) => s.trim()).filter(Boolean),
  };
}

async function sourceDoc(ctx: AdapterContext, req: CapabilityRequest, inputs: Artifact[]): Promise<{ text: string; generated: DesignDoc | null }> {
  const supplied = inputs.find((a) => a.mediaType === "text/markdown");
  if (supplied) return { text: new TextDecoder().decode((await ctx.store.bytes(supplied.id)) ?? new Uint8Array()), generated: null };
  const doc = docFromRequest(req);
  return { text: designMd(doc), generated: doc };
}

export function designLintAdapter(ctx: AdapterContext): RegisteredAdapter {
  const m = manifest({
    id: "design-lint.designmd",
    provider: "@google/design.md",
    version: DESIGN_MD_VERSION,
    operations: ["design.lint_tokens"],
    inputTypes: [],
    outputTypes: ["application/json", "text/markdown", DTCG_MIME],
    transport: "local_worker",
    license: "original",
    attribution: "Linted with @google/design.md 0.5.0 (Apache-2.0)",
    timeoutMs: 30_000,
    fallbackIds: ["design-lint.native"],
  });
  const adapter: Adapter = {
    manifest: m,
    async probe(signal) {
      const cli = resolveCli();
      if (!cli) return unavailable(`@google/design.md ${DESIGN_MD_VERSION} is not installed`, "Native token checks still run.");
      await access(cli);
      const r = await runNode(cli, ["--help"], signal);
      if (!r.stdout.includes(`v${DESIGN_MD_VERSION}`)) return unavailable(`design.md CLI did not report v${DESIGN_MD_VERSION}`);
      return available(`design.md CLI ${DESIGN_MD_VERSION}`);
    },
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      const cli = resolveCli();
      if (!cli) return failure("design.md CLI missing", 0, true);
      const { text } = await sourceDoc(ctx, req, inputs);
      const work = await ctx.store.workDir(req.id);
      try {
        const file = path.join(work, "DESIGN.md");
        await writeFile(file, text);
        const lint = await runNode(cli, ["lint", "--format", "json", file], signal);
        let parsed: { findings: LintFinding[]; summary: LintReport["summary"] };
        try {
          parsed = JSON.parse(lint.stdout);
        } catch {
          return failure(`design.md lint produced no JSON (exit ${lint.code}): ${lint.stderr.slice(0, 300)}`, performance.now() - t0, true);
        }
        const status = parsed.summary.errors === 0 ? "pass" : "fail";
        if ((status === "pass") !== (lint.code === 0)) return failure(`design.md exit code ${lint.code} disagrees with ${parsed.summary.errors} errors`, performance.now() - t0, true);
        const artifacts: Artifact[] = [];
        let dtcgExported = false;
        if (status === "pass") {
          const exp = await runNode(cli, ["export", "--format", "dtcg", file], signal);
          if (exp.code === 0) {
            JSON.parse(exp.stdout);
            artifacts.push(await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(exp.stdout), DTCG_MIME));
            dtcgExported = true;
          }
        }
        const report: LintReport = { tool: `@google/design.md ${DESIGN_MD_VERSION}`, status, summary: parsed.summary, findings: parsed.findings, dtcgExported };
        artifacts.unshift(await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(JSON.stringify(report)), "application/json"));
        artifacts.push(await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(text), "text/markdown"));
        return { ok: true, artifacts, usage: localUsage(performance.now() - t0), limitations: status === "fail" ? [`DESIGN.md has ${parsed.summary.errors} lint errors; tokens were not exported.`] : [] };
      } finally {
        await ctx.store.removeWorkDir(work).catch(() => undefined);
      }
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const report = result.artifacts.find((a) => a.mediaType === "application/json");
      if (!report) return { ok: false, problems: ["missing lint report"] };
      const r = JSON.parse(new TextDecoder().decode((await ctx.store.bytes(report.id)) ?? new Uint8Array())) as LintReport;
      return r.status === "pass" || r.status === "fail" ? { ok: true, problems: [] } : { ok: false, problems: ["report has no status"] };
    },
    cancel: noopCancel,
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}

export function nativeTokenLintAdapter(ctx: AdapterContext): RegisteredAdapter {
  const m = manifest({
    id: "design-lint.native",
    provider: "IntentOS native token checks",
    version: "0.1.0",
    operations: ["design.lint_tokens"],
    inputTypes: [],
    outputTypes: ["application/json", DTCG_MIME, "text/markdown"],
    transport: "library",
    license: "original",
    timeoutMs: 2_000,
  });
  const adapter: Adapter = {
    manifest: m,
    probe: async () => available("built in"),
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      signal.throwIfAborted();
      if (inputs.some((a) => a.mediaType === "text/markdown")) return failure("native checks read tokens, not a supplied DESIGN.md; the design.md linter is needed for that", performance.now() - t0, false);
      let doc: DesignDoc;
      try {
        doc = docFromRequest(req);
      } catch (err) {
        return failure(`invalid tokens: ${(err as Error).message}`, performance.now() - t0, false);
      }
      const findings: LintFinding[] = auditPalette(doc.palette)
        .filter((p) => !p.passes)
        .map((p) => ({ severity: "error" as const, path: `colors (${p.name})`, message: `contrast ${p.ratio}:1 is below ${p.required}:1`, rule: "native-contrast" }));
      const banned = str(req, "bannedHue", "");
      if (banned === "purple") {
        for (const [k, v] of Object.entries(doc.palette)) {
          const h = hueDegrees(v);
          if (h !== null && h >= 250 && h <= 330) findings.push({ severity: "error", path: `colors.${k}`, message: `${v} is in the excluded purple hue range`, rule: "native-banned-hue" });
        }
      }
      const errors = findings.filter((f) => f.severity === "error").length;
      const report: LintReport = { tool: "IntentOS native token checks 0.1.0", status: errors ? "fail" : "pass", summary: { errors, warnings: 0, infos: 0 }, findings, dtcgExported: true };
      const artifacts = [
        await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(JSON.stringify(report)), "application/json"),
        await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(JSON.stringify(nativeTokens(doc))), DTCG_MIME),
        await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(designMd(doc)), "text/markdown"),
      ];
      return { ok: true, artifacts, usage: localUsage(performance.now() - t0), limitations: ["Native checks cover contrast and excluded hues only; the design.md linter was not used."] };
    },
    async validate(result) {
      return result.ok ? { ok: true, problems: [] } : { ok: false, problems: [result.error] };
    },
    cancel: noopCancel,
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}


