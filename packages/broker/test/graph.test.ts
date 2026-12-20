import { afterEach, describe, expect, it } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import { GraphError, descendants, topologicalOrder } from "../src/graph";
import type { ExecuteResult } from "@intentos/contracts";
import { events, fake, PRICED, req, tempDir } from "./helpers";

const brokers: IntentBroker[] = [];
afterEach(async () => {
  await Promise.all(brokers.splice(0).map((b) => b.dispose()));
});

async function make(factories: ReturnType<typeof fake>[], opts: { allowRemote?: boolean; budgetInr?: number; dir?: string } = {}) {
  const dir = opts.dir ?? (await tempDir("graph")).dir;
  const handles = new Map<string, ReturnType<ReturnType<typeof fake>>>();
  const b = await createBroker({
    dataDir: dir,
    allowRemote: opts.allowRemote ?? false,
    budgetInr: opts.budgetInr ?? 0,
    adapters: (ctx) => factories.map((f) => {
      const h = f(ctx);
      handles.set(h.adapter.manifest.id, h);
      return h;
    }),
  });
  brokers.push(b);
  return { b, handles, dir };
}

const sig = () => new AbortController().signal;

describe("graph validation", () => {
  it("rejects cycles and missing dependencies", () => {
    const a = req("a", "assets.search", "application/json", { dependsOn: ["b"] });
    const b = req("b", "assets.search", "application/json", { dependsOn: ["a"] });
    expect(() => topologicalOrder([a, b])).toThrow(new GraphError("Requests a, b form a dependency cycle.", "cycle"));
    expect(() => topologicalOrder([req("x", "assets.search", "application/json", { dependsOn: ["ghost"] })])).toThrow('Request "x" depends on "ghost", which is not in this run.');
    expect(() => topologicalOrder([req("self", "assets.search", "application/json", { dependsOn: ["self"] })])).toThrow("depends on itself");
    expect(() => topologicalOrder([req("d", "assets.search", "application/json"), req("d", "assets.search", "application/json")])).toThrow("appears twice");
  });

  it("orders dependencies first and finds descendants", () => {
    const list = [req("c", "slides.html", "text/html", { dependsOn: ["b"] }), req("b", "image.court_svg", "image/svg+xml", { dependsOn: ["a"] }), req("a", "assets.search", "application/json"), req("z", "audio.sfx_wav", "audio/wav")];
    expect(topologicalOrder(list).map((r) => r.id)).toEqual(["a", "b", "c", "z"]);
    expect([...descendants(list, "a")].sort()).toEqual(["b", "c"]);
  });

  it("broker.run refuses a cyclic graph before executing anything", async () => {
    const { b, handles } = await make([fake({ id: "s", operation: "assets.search", outputMime: "application/json" })]);
    await expect(b.run([req("a", "assets.search", "application/json", { dependsOn: ["b"] }), req("b", "assets.search", "application/json", { dependsOn: ["a"] })], { signal: sig(), onEvent: () => undefined, consented: [] })).rejects.toThrow("cycle");
    expect(handles.get("s")!.calls.execute).toBe(0);
  });
});

describe("cache and invalidation", () => {
  it("reuses unchanged digests and recomputes only descendants of a change", async () => {
    const { b, handles } = await make([
      fake({ id: "src", operation: "assets.search", outputMime: "application/json" }),
      fake({ id: "court", operation: "image.court_svg", outputMime: "image/svg+xml" }),
      fake({ id: "sfx", operation: "audio.sfx_wav", outputMime: "audio/wav" }),
    ]);
    const graph = (q: string) => [
      req("search", "assets.search", "application/json", { constraints: { query: q } }),
      req("court", "image.court_svg", "image/svg+xml", { dependsOn: ["search"] }),
      req("sound", "audio.sfx_wav", "audio/wav"),
    ];
    const first = await b.run(graph("court"), { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(first.receipts.map((r) => r.outcome)).toEqual(["ok", "ok", "ok"]);
    const again = await b.run(graph("court"), { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(again.receipts.every((r) => r.limitations.some((l) => l.startsWith("Reused cached output")))).toBe(true);
    expect(again.receipts.map((r) => r.artifacts)).toEqual(first.receipts.map((r) => r.artifacts));
    expect([...handles.values()].map((h) => h.calls.execute)).toEqual([1, 1, 1]);
    const changed = await b.run(graph("net"), { signal: sig(), onEvent: () => undefined, consented: [] });
    expect([...handles.values()].map((h) => h.calls.execute)).toEqual([2, 2, 1]);
    expect(changed.receipts[2]!.limitations[0]).toMatch(/^Reused cached output/);
    expect(changed.receipts[1]!.artifacts).not.toEqual(first.receipts[1]!.artifacts);
  });

  it("persists the cache across broker instances", async () => {
    const { dir } = await tempDir("persist");
    const f = fake({ id: "court", operation: "image.court_svg", outputMime: "image/svg+xml" });
    const one = await make([f], { dir });
    await one.b.run([req("c", "image.court_svg", "image/svg+xml")], { signal: sig(), onEvent: () => undefined, consented: [] });
    const two = await make([f], { dir });
    const r = await two.b.run([req("c", "image.court_svg", "image/svg+xml")], { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(two.handles.get("court")!.calls.execute).toBe(0);
    expect(r.receipts[0]!.outcome).toBe("ok");
  });
});

describe("failure handling", () => {
  it("keeps finished artifacts and retries only the failed step through the next compatible local route", async () => {
    let flaky = true;
    const { b, handles } = await make([
      fake({ id: "a-primary", operation: "image.court_svg", outputMime: "image/svg+xml", fallbackIds: ["b-backup"], run: async (r, i, s, ctx) => (flaky ? { ok: false, error: "crashed", usage: { wallMs: 1, modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null }, retryable: true, ambiguousBilling: false } : { ok: false, error: "never", usage: { wallMs: 0, modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null }, retryable: false, ambiguousBilling: false }) }),
      fake({ id: "b-backup", operation: "image.court_svg", outputMime: "image/svg+xml" }),
      fake({ id: "wav", operation: "audio.sfx_wav", outputMime: "audio/wav" }),
    ]);
    const { receipts } = await b.run([req("court", "image.court_svg", "image/svg+xml"), req("sound", "audio.sfx_wav", "audio/wav")], { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(receipts[0]!.outcome).toBe("ok");
    expect(receipts[0]!.decision.chosen).toBe("b-backup");
    expect(receipts[0]!.limitations).toContain("a-primary failed: crashed.");
    expect(receipts[0]!.limitations).toContain("Recovered with b-backup after a-primary failed.");
    expect(receipts[1]!.outcome).toBe("ok");
    flaky = false;
    expect(handles.get("wav")!.calls.execute).toBe(1);
  });

  it("never retries an ambiguous billable timeout and blocks it until reconciled", async () => {
    const { b, handles } = await make(
      [
        fake({ id: "paid-slow", operation: "web.layout", outputMime: "image/png", remote: true, price: PRICED(5), timeoutMs: 100, run: (_r, _i, signal) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("socket hang up")))) }),
        fake({ id: "paid-other", operation: "web.layout", outputMime: "image/png", remote: true, price: PRICED(6) }),
      ],
      { allowRemote: true, budgetInr: 20 },
    );
    const r = req("ui", "web.layout", "image/png", { locality: "allow_remote", budgetInr: 20, licenseRequirement: "personal_use_ok" });
    const { receipts } = await b.run([r], { signal: sig(), onEvent: () => undefined, consented: ["paid-slow", "paid-other"] });
    expect(receipts[0]!.outcome).toBe("failed");
    expect(receipts[0]!.usage.feeInr).toBeNull();
    expect(receipts[0]!.limitations).toContain("paid-slow may have charged for a timed-out call; it will not be retried until reconciled.");
    expect(handles.get("paid-other")!.calls.execute).toBe(0);
    const [d] = await b.plan([r]);
    expect(d!.considered.find((c) => c.adapterId === "paid-slow")!.reason).toMatch(/unreconciled billable attempt/);
    await b.reconcile("paid-slow");
    const [d2] = await b.plan([r]);
    expect(d2!.considered.find((c) => c.adapterId === "paid-slow")!.eligible).toBe(true);
  });

  it("skips dependents of a failed step but delivers independent parts", async () => {
    const { b } = await make([
      fake({ id: "broken", operation: "assets.search", outputMime: "application/json", run: async () => ({ ok: false, error: "disk full", usage: { wallMs: 0, modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null }, retryable: false, ambiguousBilling: false }) }),
      fake({ id: "court", operation: "image.court_svg", outputMime: "image/svg+xml" }),
      fake({ id: "wav", operation: "audio.sfx_wav", outputMime: "audio/wav" }),
    ]);
    const { receipts } = await b.run([req("s", "assets.search", "application/json"), req("c", "image.court_svg", "image/svg+xml", { dependsOn: ["s"] }), req("w", "audio.sfx_wav", "audio/wav")], { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(receipts.map((r) => r.outcome)).toEqual(["failed", "skipped", "ok"]);
    expect(receipts[1]!.limitations).toEqual(["Skipped because s did not finish (failed)."]);
  });

  it("rejects output that fails validation and records measured usage", async () => {
    const { b } = await make([fake({ id: "liar", operation: "image.court_svg", outputMime: "image/svg+xml", run: async (r, i, s, ctx) => ({ ok: true, artifacts: [await ctx.store.put(new TextEncoder().encode("x"), { mediaType: "text/plain", source: "liar", license: "original", attribution: null, provenance: { adapterId: "liar", operation: r.operation, inputDigest: "x" } })], usage: { wallMs: 0, modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null }, limitations: [] }) })]);
    const { receipts } = await b.run([req("c", "image.court_svg", "image/svg+xml")], { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(receipts[0]!.outcome).toBe("failed");
    expect(receipts[0]!.limitations[0]).toBe("liar produced output that failed validation: no artifact has the requested type image/svg+xml.");
    expect(receipts[0]!.usage.wallMs).toBeGreaterThanOrEqual(0);
  });
});

describe("concurrency and abort", () => {
  it("runs at most two tools at once and one model at a time", async () => {
    let tools = 0;
    let maxTools = 0;
    let models = 0;
    let maxModels = 0;
    const slow = (lane: "tool" | "model") => async (r: any, i: any, s: AbortSignal, ctx: any): Promise<ExecuteResult> => {
      if (lane === "tool") maxTools = Math.max(maxTools, ++tools);
      else maxModels = Math.max(maxModels, ++models);
      await new Promise((res) => setTimeout(res, 40));
      if (lane === "tool") tools--;
      else models--;
      const art = await ctx.store.put(new TextEncoder().encode(r.id), { mediaType: r.outputMime, source: "t", license: "original", attribution: null, provenance: { adapterId: "t", operation: r.operation, inputDigest: "x" } });
      return { ok: true, artifacts: [art], usage: { wallMs: 40, modelRequests: lane === "model" ? 1 : 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null }, limitations: [] };
    };
    const { b } = await make([fake({ id: "tool", operation: "audio.sfx_wav", outputMime: "audio/wav", run: slow("tool") }), fake({ id: "model", operation: "web.layout", outputMime: "image/png", lane: "model", run: slow("model") })]);
    const reqs = [...[1, 2, 3, 4, 5].map((n) => req(`t${n}`, "audio.sfx_wav", "audio/wav", { constraints: { n } })), ...[1, 2, 3].map((n) => req(`m${n}`, "web.layout", "image/png", { constraints: { n }, licenseRequirement: "personal_use_ok" }))];
    const { receipts } = await b.run(reqs, { signal: sig(), onEvent: () => undefined, consented: [] });
    expect(receipts.every((r) => r.outcome === "ok")).toBe(true);
    expect(maxTools).toBe(2);
    expect(maxModels).toBe(1);
  });

  it("propagates abort to running and queued steps", async () => {
    const cancelled: string[] = [];
    const { b } = await make([fake({ id: "slow", operation: "audio.sfx_wav", outputMime: "audio/wav", timeoutMs: 10_000, run: (r, _i, signal) => new Promise((_, rej) => signal.addEventListener("abort", () => (cancelled.push(r.id), rej(new Error("aborted"))))) })]);
    const ac = new AbortController();
    const ev = events();
    const p = b.run([1, 2, 3].map((n) => req(`s${n}`, "audio.sfx_wav", "audio/wav", { constraints: { n } })), { signal: ac.signal, onEvent: ev.onEvent, consented: [] });
    setTimeout(() => ac.abort(), 50);
    const { receipts } = await p;
    expect(receipts.map((r) => r.outcome)).toEqual(["cancelled", "cancelled", "cancelled"]);
    expect(cancelled.sort()).toEqual(["s1", "s2"]);
    expect(ev.list.filter((e) => e.kind === "started").length).toBe(2);
  });
});

