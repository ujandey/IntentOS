import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import { DTCG_MIME, type LintReport } from "../src/adapters/design-lint";
import { req, tempDir } from "./helpers";

let b: IntentBroker;
const sig = () => new AbortController().signal;
const night = { name: "Campus Night Smash", description: "Loud but clean night tournament site.", bg: "#0d1117", surface: "#161b22", ink: "#f2f4f3", muted: "#9aa4ad", accent: "#f5c518", accentInk: "#0d1117", rationale: "Night means a near-black ground|Loud means one saturated yellow accent|No purple anywhere" };

beforeAll(async () => {
  const { dir } = await tempDir("design");
  b = await createBroker({ dataDir: dir, allowRemote: false, budgetInr: 0, defaults: { stitch: false } });
});
afterAll(() => b.dispose());

async function json<T>(id: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode((await b.artifactBytes(id))!)) as T;
}

describe("design.lint_tokens via @google/design.md 0.5.0", () => {
  it("probes the pinned CLI", async () => {
    const p = await b.probeAll(sig());
    expect(p["design-lint.designmd"]).toEqual({ available: true, detail: "design.md CLI 0.5.0" });
  });

  it("lints a generated DESIGN.md, exports DTCG tokens and matches the passing snapshot", async () => {
    const { receipts, artifacts } = await b.run([req("lint", "design.lint_tokens", "application/json", { constraints: night })], { signal: sig(), onEvent: () => undefined, consented: [] });
    const r = receipts[0]!;
    expect(r.outcome).toBe("ok");
    expect(r.decision.chosen).toBe("design-lint.designmd");
    expect(r.decision.explanation).toBe("Chose design-lint.designmd for design.lint_tokens over design-lint.native because it is the primary route and design-lint.native is its declared fallback.");
    const byType = Object.fromEntries(r.artifacts.map((id) => [artifacts.find((a) => a.id === id)!.mediaType, id]));
    const report = await json<LintReport>(byType["application/json"]!);
    expect(report).toMatchSnapshot("passing-report");
    const dtcg = await json<{ color: { tertiary: { $value: { hex: string } } } }>(byType[DTCG_MIME]!);
    expect(dtcg.color.tertiary.$value.hex).toBe("#f5c518");
    const md = new TextDecoder().decode((await b.artifactBytes(byType["text/markdown"]!))!);
    expect(md).toMatchSnapshot("passing-design-md");
  });

  it("lints a failing document and matches the failing snapshot", async () => {
    const doc = await b.importArtifact(readFileSync(path.join(import.meta.dirname, "fixtures", "DESIGN.fail.md")), { mediaType: "text/markdown", source: "fixture", license: "original", attribution: null });
    const { receipts } = await b.run([req("lint-bad", "design.lint_tokens", "application/json", { inputArtifactIds: [doc.id] })], { signal: sig(), onEvent: () => undefined, consented: [] });
    const r = receipts[0]!;
    expect(r.outcome).toBe("ok");
    const report = await json<LintReport>(r.artifacts[0]!);
    expect(report.status).toBe("fail");
    expect(report.dtcgExported).toBe(false);
    expect(report).toMatchSnapshot("failing-report");
    expect(r.limitations).toContain("DESIGN.md has 2 lint errors; tokens were not exported.");
  });

  it("keeps native token JSON available without the package and enforces the purple ban", async () => {
    const { receipts } = await b.run([req("native", "design.lint_tokens", "application/json", { constraints: { ...night, accent: "#8b5cf6", bannedHue: "purple", preferAdapter: "design-lint.native" } })], { signal: sig(), onEvent: () => undefined, consented: [] });
    const r = receipts[0]!;
    expect(r.decision.chosen).toBe("design-lint.native");
    const report = await json<LintReport>(r.artifacts[0]!);
    expect(report.findings.map((f) => f.rule)).toContain("native-banned-hue");
    const tokens = await json<{ color: Record<string, { $value: string }> }>(r.artifacts[1]!);
    expect(tokens.color.accent!.$value).toBe("#8b5cf6");
  });
});

