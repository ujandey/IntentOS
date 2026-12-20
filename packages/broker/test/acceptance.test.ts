import net from "node:net";
import tls from "node:tls";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import { defaultAdapters } from "../src/adapters";
import { stitchAdapter, type StitchPort } from "../src/adapters/stitch";
import { parseWav } from "../src/wav";
import { svgProblems } from "../src/svg";
import { events, fake, PRICED, req, tempDir } from "./helpers";

const sig = () => new AbortController().signal;
const brokers: IntentBroker[] = [];
let connects: unknown[] = [];

beforeEach(() => {
  connects = [];
  vi.spyOn(net.Socket.prototype, "connect").mockImplementation(function (this: net.Socket, ...args: unknown[]) {
    connects.push(args[0]);
    throw new Error("network blocked by test");
  });
  vi.spyOn(tls, "connect").mockImplementation((...args: unknown[]) => {
    connects.push(args[0]);
    throw new Error("network blocked by test");
  });
  vi.stubGlobal("fetch", vi.fn(async () => {
    throw new Error("network blocked by test");
  }));
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await Promise.all(brokers.splice(0).map((b) => b.dispose()));
});

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

function spyStitch(calls: string[], key: { value: string | undefined }) {
  const port: StitchPort = {
    generate: async (brief) => (calls.push(`generate:${brief}`), { screenId: "s1", imageUrl: "https://lh3.googleusercontent.com/f.png", htmlUrl: "https://storage.googleapis.com/f.html" }),
    variants: async () => [],
    close: async () => undefined,
  };
  return (ctx: Parameters<typeof stitchAdapter>[0]) =>
    stitchAdapter(ctx, {
      apiKey: () => (calls.push("key-read"), key.value),
      port: async () => (calls.push("port"), port),
      net: {
        lookup: async () => [{ address: "142.250.1.1", family: 4 }],
        fetch: (async (u: URL) => new Response(String(u).endsWith(".png") ? new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) : "<html>fixture</html>", { headers: { "content-type": String(u).endsWith(".png") ? "image/png" : "text/html" } })) as typeof fetch,
      },
    });
}

describe("routing acceptance 1: offline laptop, no subscriptions", () => {
  it("produces a court SVG, original WAV, design tokens and working slides with no network traffic", async () => {
    const { dir } = await tempDir("accept1");
    const b = await createBroker({ dataDir: dir, allowRemote: false, budgetInr: 0 });
    brokers.push(b);
    const ev = events();
    const { receipts } = await b.run(
      [
        req("court", "image.court_svg", "image/svg+xml", { constraints: { preferTransport: "mcp_stdio" } }),
        req("hit", "audio.sfx_wav", "audio/wav", { constraints: { sound: "shuttle_hit" } }),
        req("tokens", "design.lint_tokens", "application/json", { constraints: { name: "Campus Night Smash" } }),
        req("deck", "slides.html", "text/html", { constraints: { title: "Campus Night Smash", slide1: "Fixtures|Court 1 at 6 pm" } }),
      ],
      { signal: sig(), onEvent: ev.onEvent, consented: [] },
    );
    expect(receipts.map((r) => [r.requestId, r.outcome, r.decision.chosen])).toEqual([
      ["court", "ok", "court-svg.mcp"],
      ["hit", "ok", "sfx-wav.procedural"],
      ["tokens", "ok", "design-lint.designmd"],
      ["deck", "ok", "slides-html.local"],
    ]);
    expect(svgProblems(new TextDecoder().decode((await b.artifactBytes(receipts[0]!.artifacts[0]!))!))).toEqual([]);
    expect(parseWav((await b.artifactBytes(receipts[1]!.artifacts[0]!))!).durationSec).toBeGreaterThan(0.1);
    expect(receipts.every((r) => r.leftDevice.length === 0 && r.usage.remoteRequests === 0 && r.usage.feeInr === 0)).toBe(true);
    expect(ev.list.some((e) => e.kind === "consent_needed")).toBe(false);
    expect(connects).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("routing acceptance 3: broken connected services under a strict ₹0 budget", () => {
  it("keeps the local path usable and makes no unauthorized or fictitious calls", async () => {
    const { dir } = await tempDir("accept3");
    const unavailable = { costClass: "unavailable" as const, amountInr: null, source: "consumer subscription grants no API rights", checkedAt: "2026-12-19T00:00:00Z", expiresAt: null };
    const expiredQuota = { ...PRICED(0, "free_remote_quota"), expiresAt: "2026-01-01T00:00:00Z" };
    const handles: Record<string, { calls: { execute: number } }> = {};
    const reg = (f: ReturnType<typeof fake>) => (ctx: Parameters<ReturnType<typeof fake>>[0]) => {
      const h = f(ctx);
      handles[h.adapter.manifest.id] = h;
      return h;
    };
    const b = await createBroker({
      dataDir: dir,
      allowRemote: true,
      budgetInr: 0,
      adapters: (ctx) => [
        reg(fake({ id: "local-court", operation: "image.court_svg", outputMime: "image/svg+xml" }))(ctx),
        reg(fake({ id: "sub-no-api", operation: "image.court_svg", outputMime: "image/svg+xml", remote: true, price: unavailable }))(ctx),
        reg(fake({ id: "expired-quota", operation: "image.court_svg", outputMime: "image/svg+xml", remote: true, price: expiredQuota }))(ctx),
        reg(fake({ id: "revoked", operation: "image.court_svg", outputMime: "image/svg+xml", remote: true, available: false, price: PRICED(0, "free_remote_quota") }))(ctx),
        reg(fake({ id: "slow-metered", operation: "image.court_svg", outputMime: "image/svg+xml", remote: true, price: PRICED(3), timeoutMs: 50 }))(ctx),
      ],
    });
    brokers.push(b);
    const r = req("court", "image.court_svg", "image/svg+xml", { locality: "allow_remote" });
    const { receipts } = await b.run([r], { signal: sig(), onEvent: () => undefined, consented: ["sub-no-api", "expired-quota", "revoked", "slow-metered"] });
    expect(receipts[0]!.outcome).toBe("ok");
    expect(receipts[0]!.decision.chosen).toBe("local-court");
    expect(Object.fromEntries(receipts[0]!.decision.considered.map((c) => [c.adapterId, c.reason]))).toEqual({
      "expired-quota": "expired-quota has an unknown price, so it is blocked under the ₹0 cap.",
      "local-court": "local-court is eligible, runs on this device via library, ₹0, declared timeout 1 s; ranked #1.",
      revoked: "revoked is unavailable: test says no",
      "slow-metered": "slow-metered costs ₹3, over the ₹0 cap.",
      "sub-no-api": "sub-no-api has no usable pricing or access (consumer subscription grants no API rights).",
    });
    expect(Object.fromEntries(Object.entries(handles).map(([k, v]) => [k, v.calls.execute]))).toEqual({ "local-court": 1, "sub-no-api": 0, "expired-quota": 0, revoked: 0, "slow-metered": 0 });
    expect(receipts[0]!.usage).toMatchObject({ remoteRequests: 0, modelRequests: 0, feeInr: 0 });
    expect(b.spentInr()).toBe(0);
  });
});

describe("routing acceptance 4: trim my clip to the first 12 seconds and make it vertical", () => {
  it("selects media tools only, asks for the missing clip and never consults Stitch", async () => {
    const { dir } = await tempDir("accept4");
    const calls: string[] = [];
    const key = { value: "fixture-key" as string | undefined };
    const b = await createBroker({ dataDir: dir, allowRemote: true, budgetInr: 100, adapters: (ctx) => [...defaultAdapters(ctx, { stitch: false }), spyStitch(calls, key)(ctx)] });
    brokers.push(b);
    const trim = req("trim", "video.trim", "video/mp4", { constraints: { startSec: 0, durationSec: 12, aspect: "9:16" }, locality: "allow_remote", budgetInr: 100 });
    const { receipts } = await b.run([trim], { signal: sig(), onEvent: () => undefined, consented: ["ui-variants.stitch"] });
    expect(receipts[0]!.outcome).toBe("skipped");
    expect(receipts[0]!.decision.considered.map((c) => c.adapterId)).toEqual(["video-trim.ffmpeg"]);
    expect(receipts[0]!.limitations).toEqual(["Nothing can run yet: video.trim needs video/* input, so ask the user to add it."]);
    expect(calls).toEqual([]);
    expect(connects).toEqual([]);
  });
});

describe("routing acceptance 5: scoped routing", () => {
  it("a formal deck edit touches slides only; a practice game routes court and sound independently", async () => {
    const { dir } = await tempDir("accept5");
    const probes: Record<string, { calls: { probe: number; execute: number } }> = {};
    const b = await createBroker({
      dataDir: dir,
      allowRemote: false,
      budgetInr: 0,
      adapters: (ctx) => {
        const extra = [fake({ id: "video-x", operation: "video.trim", outputMime: "video/mp4", inputTypes: ["video/*"] }), fake({ id: "thumb-x", operation: "video.thumbnail", outputMime: "image/png", inputTypes: ["video/*"] })].map((f) => f(ctx));
        for (const h of extra) probes[h.adapter.manifest.id] = h;
        return [...defaultAdapters(ctx, { stitch: false, ffmpeg: { binDirs: [] } }).filter((r) => !r.adapter.manifest.operations.some((o) => o.startsWith("video."))), ...extra];
      },
    });
    brokers.push(b);
    const deck = await b.run([req("deck", "slides.html", "text/html", { constraints: { title: "Q4 review", slide1: "Results|Up 12%", tone: "formal" } })], { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(deck.receipts[0]!.decision.considered.map((c) => c.adapterId)).toEqual(["slides-html.local"]);
    expect(new TextDecoder().decode((await b.artifactBytes(deck.receipts[0]!.artifacts[0]!))!)).toContain("Georgia");
    const game = await b.run(
      [req("court", "image.court_svg", "image/svg+xml", { constraints: { mcpTool: "generate_court_svg", orientation: "portrait" } }), req("hit", "audio.sfx_wav", "audio/wav", { constraints: { sound: "bogus" } }), req("whistle", "audio.sfx_wav", "audio/wav", { constraints: { sound: "whistle" } }), req("physics", "game.physics", "application/vnd.intentos.physics+json", { constraints: { seed: 7 } })],
      { signal: sig(), onEvent: () => undefined, consented: [] },
    );
    expect(game.receipts.map((r) => r.outcome)).toEqual(["ok", "failed", "ok", "ok"]);
    expect(game.receipts.map((r) => r.decision.chosen)).toEqual(["court-svg.library", "sfx-wav.procedural", "sfx-wav.procedural", "game-physics.practice-sim"]);
    expect(JSON.parse(new TextDecoder().decode((await b.artifactBytes(game.receipts[3]!.artifacts[0]!))!)).seed).toBe(7);
    expect(Object.values(probes).every((p) => p.calls.probe === 0 && p.calls.execute === 0)).toBe(true);
  });
});

describe("routing acceptance 6: disconnect a provider mid-project", () => {
  it("keeps authorized assets, makes no further remote calls, stores no credential and blocks redistribution of the affected asset only", async () => {
    const { dir } = await tempDir("accept6");
    const calls: string[] = [];
    const key = { value: "fixture-key-DO-NOT-STORE" as string | undefined };
    const b = await createBroker({ dataDir: dir, allowRemote: true, budgetInr: 100, adapters: (ctx) => [...defaultAdapters(ctx, { stitch: false }), spyStitch(calls, key)(ctx)] });
    brokers.push(b);
    const ui = req("ui", "ui.variants", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok", budgetInr: 50, constraints: { brief: "Night tournament" } });
    const court = req("court", "image.court_svg", "image/svg+xml");
    const first = await b.run([ui, court], { signal: sig(), onEvent: () => undefined, consented: ["ui-variants.stitch"] });
    expect(first.receipts.map((r) => r.outcome)).toEqual(["ok", "ok"]);
    const stitchArtifacts = first.receipts[0]!.artifacts;
    key.value = undefined;
    b.invalidateProbes("ui-variants.stitch");
    calls.length = 0;
    const second = await b.run([{ ...ui, constraints: { brief: "Night tournament, bigger type" } }, court], { signal: sig(), onEvent: () => undefined, consented: ["ui-variants.stitch"] });
    expect(second.receipts[0]!.outcome).toBe("skipped");
    expect(second.receipts[0]!.decision.considered[0]!.reason).toBe("ui-variants.stitch is unavailable: no Stitch API key is connected");
    expect(second.receipts[1]!.outcome).toBe("ok");
    expect(calls.filter((c) => c !== "key-read")).toEqual([]);
    for (const id of stitchArtifacts) expect(await b.artifactBytes(id)).not.toBeNull();
    for (const f of files(dir)) expect(readFileSync(f).includes("fixture-key-DO-NOT-STORE")).toBe(false);
    key.value = "fixture-key-DO-NOT-STORE";
    b.invalidateProbes();
    const redistribution = await b.plan([{ ...ui, licenseRequirement: "redistributable" }, court]);
    expect(redistribution[0]!.considered[0]!.reason).toBe('ui-variants.stitch output is under "provider-terms", which is not verified as redistributable.');
    expect(redistribution[1]!.chosen).toBe("court-svg.library");
    expect(connects).toEqual([]);
  });
});

