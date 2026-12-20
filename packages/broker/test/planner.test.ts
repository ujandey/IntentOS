import { afterEach, describe, expect, it } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import { events, fake, PRICED, req, tempDir } from "./helpers";

const brokers: IntentBroker[] = [];
afterEach(async () => {
  await Promise.all(brokers.splice(0).map((b) => b.dispose()));
});

async function make(factories: ReturnType<typeof fake>[], opts: { allowRemote?: boolean; budgetInr?: number } = {}) {
  const { dir } = await tempDir("plan");
  const handles: ReturnType<ReturnType<typeof fake>>[] = [];
  const b = await createBroker({
    dataDir: dir,
    allowRemote: opts.allowRemote ?? false,
    budgetInr: opts.budgetInr ?? 0,
    adapters: (ctx) => factories.map((f) => {
      const h = f(ctx);
      handles.push(h);
      return h;
    }),
  });
  brokers.push(b);
  return { b, handles };
}

describe("planner eligibility and ranking", () => {
  it("prefers free local, explains every candidate and tie-breaks by id", async () => {
    const { b } = await make([
      fake({ id: "b-local", operation: "image.court_svg", outputMime: "image/svg+xml", timeoutMs: 1000 }),
      fake({ id: "a-local", operation: "image.court_svg", outputMime: "image/svg+xml", timeoutMs: 1000 }),
      fake({ id: "c-slow", operation: "image.court_svg", outputMime: "image/svg+xml", timeoutMs: 5000 }),
      fake({ id: "d-png", operation: "image.court_svg", outputMime: "image/png" }),
      fake({ id: "e-down", operation: "image.court_svg", outputMime: "image/svg+xml", available: false }),
      fake({ id: "f-remote", operation: "image.court_svg", outputMime: "image/svg+xml", remote: true }),
      fake({ id: "g-unrelated", operation: "audio.sfx_wav", outputMime: "audio/wav" }),
    ]);
    const [d] = await b.plan([req("court", "image.court_svg", "image/svg+xml")]);
    expect(d).toEqual({
      requestId: "court",
      chosen: "a-local",
      explanation: "Chose a-local for image.court_svg over b-local because it wins the tie-break by id.",
      considered: [
        { adapterId: "a-local", eligible: true, reason: "a-local is eligible, runs on this device via library, ₹0, declared timeout 1 s; ranked #1." },
        { adapterId: "b-local", eligible: true, reason: "b-local is eligible, runs on this device via library, ₹0, declared timeout 1 s; ranked #2." },
        { adapterId: "c-slow", eligible: true, reason: "c-slow is eligible, runs on this device via library, ₹0, declared timeout 5 s; ranked #3." },
        { adapterId: "d-png", eligible: false, reason: "d-png cannot produce image/svg+xml; it outputs image/png." },
        { adapterId: "e-down", eligible: false, reason: "e-down is unavailable: test says no" },
        { adapterId: "f-remote", eligible: false, reason: "f-remote would send data to api.example.test, but this request must stay on this device." },
      ],
    });
  });

  it("honours an explicit preference before cost ties", async () => {
    const { b } = await make([
      fake({ id: "a-local", operation: "image.court_svg", outputMime: "image/svg+xml" }),
      fake({ id: "z-mcp", operation: "image.court_svg", outputMime: "image/svg+xml", transport: "mcp_stdio" }),
    ]);
    const [d] = await b.plan([req("court", "image.court_svg", "image/svg+xml", { constraints: { preferTransport: "mcp_stdio" } })]);
    expect(d!.chosen).toBe("z-mcp");
    expect(d!.explanation).toBe("Chose z-mcp for image.court_svg over a-local because it matches the stated preference.");
  });

  it("ranks a cheaper metered route above a dearer one and rejects over-cap prices", async () => {
    const { b } = await make(
      [
        fake({ id: "cheap", operation: "web.layout", outputMime: "image/png", remote: true, price: PRICED(2) }),
        fake({ id: "dear", operation: "web.layout", outputMime: "image/png", remote: true, price: PRICED(8) }),
        fake({ id: "too-dear", operation: "web.layout", outputMime: "image/png", remote: true, price: PRICED(50) }),
      ],
      { allowRemote: true, budgetInr: 20 },
    );
    const [d] = await b.plan([req("ui", "web.layout", "image/png", { locality: "allow_remote", budgetInr: 10, licenseRequirement: "personal_use_ok" })]);
    expect(d!.chosen).toBe("cheap");
    expect(d!.considered.find((c) => c.adapterId === "too-dear")!.reason).toBe("too-dear costs ₹50, over the ₹10 cap.");
    expect(d!.explanation).toBe("Chose cheap for web.layout over dear because it has the lower expected charge.");
  });

  it("blocks unknown cost under a strict ₹0 cap and never treats it as free", async () => {
    const unknown = { costClass: "unknown" as const, amountInr: null, source: "no price published", checkedAt: null, expiresAt: null };
    const { b, handles } = await make([fake({ id: "mystery", operation: "web.layout", outputMime: "image/png", remote: true, price: unknown })], { allowRemote: true, budgetInr: 0 });
    const ev = events();
    const [d] = await b.plan([req("ui", "web.layout", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok" })]);
    expect(d!.chosen).toBeNull();
    expect(d!.considered[0]!.reason).toBe("mystery has an unknown price, so it is blocked under the ₹0 cap.");
    const { receipts } = await b.run([req("ui", "web.layout", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok" })], { signal: new AbortController().signal, onEvent: ev.onEvent, consented: ["mystery"] });
    expect(receipts[0]!.outcome).toBe("skipped");
    expect(handles[0]!.calls.execute).toBe(0);
  });

  it("treats expired price evidence as unknown", async () => {
    const expired = { ...PRICED(1), expiresAt: "2020-01-01T00:00:00Z" };
    const { b } = await make([fake({ id: "stale", operation: "web.layout", outputMime: "image/png", remote: true, price: expired })], { allowRemote: true, budgetInr: 0 });
    const [d] = await b.plan([req("ui", "web.layout", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok" })]);
    expect(d!.considered[0]!.reason).toBe("stale has an unknown price, so it is blocked under the ₹0 cap.");
  });

  it("requires consent before a remote action and runs only when consented", async () => {
    const quota = { costClass: "free_remote_quota" as const, amountInr: 0, source: "verified quota", checkedAt: "2026-12-19T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z" };
    const { b, handles } = await make([fake({ id: "remote-ui", operation: "web.layout", outputMime: "image/png", remote: true, price: quota })], { allowRemote: true });
    const r = req("ui", "web.layout", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok", constraints: { brief: "Night tournament site" } });
    const ev = events();
    const first = await b.run([r], { signal: new AbortController().signal, onEvent: ev.onEvent, consented: [] });
    expect(first.receipts[0]!.outcome).toBe("skipped");
    expect(handles[0]!.calls.execute).toBe(0);
    const consent = ev.list.find((e) => e.kind === "consent_needed");
    expect(consent).toMatchObject({ kind: "consent_needed", requestId: "ui", adapterId: "remote-ui", leavesDevice: ["approved brief (21 characters)"], why: "sends data to api.example.test", ceilingInr: 0 });
    const second = await b.run([r], { signal: new AbortController().signal, onEvent: () => undefined, consented: ["remote-ui"] });
    expect(second.receipts[0]!.outcome).toBe("ok");
    expect(second.receipts[0]!.leftDevice).toEqual(["api.example.test"]);
    expect(handles[0]!.calls.execute).toBe(1);
  });

  it("blocks remote adapters entirely when connected services are off", async () => {
    const { b } = await make([fake({ id: "remote-ui", operation: "web.layout", outputMime: "image/png", remote: true, price: PRICED(0, "free_remote_quota") })], { allowRemote: false });
    const [d] = await b.plan([req("ui", "web.layout", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok" })]);
    expect(d!.considered[0]!.reason).toBe("remote-ui is a connected service and connected services are turned off.");
  });

  it("blocks non-redistributable output when redistribution is required", async () => {
    const { b } = await make([fake({ id: "terms", operation: "image.court_svg", outputMime: "image/svg+xml", license: "provider-terms" })]);
    const [d] = await b.plan([req("court", "image.court_svg", "image/svg+xml")]);
    expect(d!.considered[0]!.reason).toBe('terms output is under "provider-terms", which is not verified as redistributable.');
  });

  it("says what input is missing instead of guessing", async () => {
    const { b } = await make([fake({ id: "trimmer", operation: "video.trim", outputMime: "video/mp4", inputTypes: ["video/*"] })]);
    const [d] = await b.plan([req("trim", "video.trim", "video/mp4")]);
    expect(d!.chosen).toBeNull();
    expect(d!.explanation).toBe("Nothing can run yet: video.trim needs video/* input, so ask the user to add it.");
  });
});

