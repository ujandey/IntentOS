import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import type { SlopReport } from "../src/adapters/impeccable";
import { findInstalledPackage } from "../src/pkg";
import { req, tempDir } from "./helpers";

const fixtures = path.join(import.meta.dirname, "fixtures");
const sig = () => new AbortController().signal;
let b: IntentBroker;

beforeAll(async () => {
  const { dir } = await tempDir("impeccable");
  b = await createBroker({ dataDir: dir, allowRemote: false, budgetInr: 0, defaults: { stitch: false } });
});
afterAll(() => b.dispose());

async function scan(file: string, id: string) {
  const art = await b.importArtifact(readFileSync(path.join(fixtures, file)), { mediaType: "text/html", source: "fixture", license: "original", attribution: null });
  return b.run([req(id, "design.detect_slop", "application/json", { inputArtifactIds: [art.id] })], { signal: sig(), onEvent: () => undefined, consented: [] });
}

describe("design.detect_slop via impeccable 4.13.16", () => {
  it("probes the checksum-verified engine and lists its rules", async () => {
    const p = (await b.probeAll(sig()))["detect-slop.impeccable"]!;
    expect(p.available).toBe(true);
    expect(p.available && p.detail).toMatch(/^impeccable 4\.13\.16 engine 0\.1\.51, \d+ rules, offline$/);
  });

  it("finds real anti-patterns in a known fixture and surfaces the top three with locations", async () => {
    const { receipts } = await scan("slop/index.html", "slop");
    expect(receipts[0]!.outcome).toBe("ok");
    const report = JSON.parse(new TextDecoder().decode((await b.artifactBytes(receipts[0]!.artifacts[0]!))!)) as SlopReport;
    expect(report.status).toBe("findings");
    expect(report.total).toBeGreaterThanOrEqual(4);
    expect(report.top).toHaveLength(3);
    expect(new Set(report.top.map((f) => f.rule)).size).toBe(3);
    expect(report.top.map((f) => f.rule)).toEqual(expect.arrayContaining(["side-tab", "gradient-text"]));
    for (const f of report.top) expect(f.file).toBe("index.html");
    expect(report.top[0]!.line).toBeGreaterThan(0);
    expect(report.autoApplied).toBe(false);
    expect(receipts[0]!.limitations[0]).toMatch(/nothing was changed automatically/);
  });

  it("distinguishes a clean result from a detector failure", async () => {
    const clean = await scan("clean/index.html", "clean");
    const report = JSON.parse(new TextDecoder().decode((await b.artifactBytes(clean.receipts[0]!.artifacts[0]!))!)) as SlopReport;
    expect(report).toMatchObject({ status: "clean", total: 0, top: [] });
  });

  it("treats advisory findings at exit 0 as findings, not as a detector failure", async () => {
    const { receipts } = await scan("advisory/index.html", "advisory");
    expect(receipts[0]!.outcome).toBe("ok");
    const report = JSON.parse(new TextDecoder().decode((await b.artifactBytes(receipts[0]!.artifacts[0]!))!)) as SlopReport;
    expect(report.status).toBe("findings");
    expect(report.top.map((f) => f.rule)).toContain("flat-type-hierarchy");
  });

  it("shows unchecked, not clean, when the engine is missing", async () => {
    const { dir } = await tempDir("noimp");
    const b2 = await createBroker({ dataDir: dir, allowRemote: false, budgetInr: 0, defaults: { stitch: false, impeccable: { binaryPath: path.join(dir, "missing-engine") } } });
    const art = await b2.importArtifact(readFileSync(path.join(fixtures, "slop/index.html")), { mediaType: "text/html", source: "fixture", license: "original", attribution: null });
    const { receipts } = await b2.run([req("slop", "design.detect_slop", "application/json", { inputArtifactIds: [art.id] })], { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(receipts[0]!.outcome).toBe("skipped");
    expect(receipts[0]!.artifacts).toEqual([]);
    expect(receipts[0]!.decision.considered[0]!.reason).toMatch(/^detect-slop\.impeccable is unavailable: impeccable is not installed/);
    await b2.dispose();
  });
});

const sandbox = "/usr/bin/sandbox-exec";
describe.skipIf(!existsSync(sandbox))("impeccable runs with network denied", () => {
  it("still reports the same findings inside a no-network sandbox", async () => {
    const pkg = findInstalledPackage("@impeccable/cli-darwin-arm64");
    expect(pkg).not.toBeNull();
    if (!pkg) return;
    const { dir } = await tempDir("sandbox");
    const bin = path.join(pkg.dir, "bin", "impeccable");
    let out = "";
    let code = 0;
    try {
      out = execFileSync(sandbox, ["-p", "(version 1)(allow default)(deny network*)", bin, "detect", "--json", path.join(fixtures, "slop")], { env: { HOME: dir, IMPECCABLE_HOME: `${dir}/.impeccable`, IMPECCABLE_OFFLINE: "1", DO_NOT_TRACK: "1", PATH: "/usr/bin:/bin" } }).toString();
    } catch (err) {
      code = (err as { status: number }).status;
      out = String((err as { stdout: Buffer }).stdout);
    }
    expect(code).toBe(2);
    expect((JSON.parse(out) as { antipattern: string }[]).map((f) => f.antipattern)).toContain("side-tab");
  });
});

