import { afterEach, describe, expect, it } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import { stitchAdapter, QUARANTINED_HTML, type StitchPort } from "../src/adapters/stitch";
import { isPrivateAddress, safeDownload, type NetDeps } from "../src/net";
import { events, req, tempDir } from "./helpers";

// FIXTURE: every response below is a hand-written test fixture, not Stitch output.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const FIXTURE_HTML = "<html><body><script>window.top.location='x'</script>fixture</body></html>";

type Route = { status?: number; type?: string; body?: Uint8Array<ArrayBuffer> | string; location?: string; length?: number };
function fixtureNet(routes: Record<string, Route>, dns: Record<string, string> = {}): NetDeps & { fetched: string[] } {
  const fetched: string[] = [];
  return {
    fetched,
    lookup: async (host) => [{ address: dns[host] ?? "142.250.1.1", family: 4 }],
    fetch: (async (input: URL | string) => {
      const url = String(input);
      fetched.push(url);
      const r = routes[url.split("?")[0]!];
      if (!r) return new Response("missing", { status: 404 });
      const headers = new Headers();
      if (r.type) headers.set("content-type", r.type);
      if (r.location) headers.set("location", r.location);
      if (r.length !== undefined) headers.set("content-length", String(r.length));
      return new Response(r.body ?? null, { status: r.status ?? 200, headers });
    }) as typeof fetch,
  };
}

function fixturePort(calls: string[], opts: { hang?: boolean } = {}): StitchPort {
  return {
    async generate(brief, signal) {
      calls.push(`generate:${brief}`);
      if (opts.hang) await new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted"))));
      return { screenId: "s1", imageUrl: "https://lh3.googleusercontent.com/fixture-1.png?sig=SECRET", htmlUrl: "https://storage.googleapis.com/fixture-1.html?sig=SECRET" };
    },
    async variants(screenId, _i, count) {
      calls.push(`variants:${screenId}:${count}`);
      return [{ screenId: "s2", imageUrl: "https://lh3.googleusercontent.com/fixture-2.png", htmlUrl: "https://storage.googleapis.com/fixture-2.html" }];
    },
    close: async () => undefined,
  };
}

const goodRoutes = {
  "https://lh3.googleusercontent.com/fixture-1.png": { type: "image/png", body: PNG },
  "https://lh3.googleusercontent.com/fixture-2.png": { type: "image/png", body: PNG },
  "https://storage.googleapis.com/fixture-1.html": { type: "text/html", body: FIXTURE_HTML },
  "https://storage.googleapis.com/fixture-2.html": { type: "text/html", body: FIXTURE_HTML },
};

const brokers: IntentBroker[] = [];
afterEach(async () => {
  await Promise.all(brokers.splice(0).map((b) => b.dispose()));
});

async function make(opts: { budgetInr: number; key?: string | undefined; hang?: boolean }) {
  const { dir } = await tempDir("stitch");
  const calls: string[] = [];
  const net = fixtureNet(goodRoutes);
  const b = await createBroker({
    dataDir: dir,
    allowRemote: true,
    budgetInr: opts.budgetInr,
    adapters: (ctx) => [stitchAdapter(ctx, { apiKey: () => ("key" in opts ? opts.key : "fixture-key"), port: async () => fixturePort(calls, { hang: opts.hang ?? false }), net })],
  });
  brokers.push(b);
  return { b, calls, net };
}

const BRIEF = "Night badminton tournament, loud but clean, no purple";
const uiReq = (budgetInr: number, extra: Record<string, string | number> = {}, id = "ui") => req(id, "ui.variants", "image/png", { locality: "allow_remote", licenseRequirement: "personal_use_ok", budgetInr, constraints: { brief: BRIEF, variants: 1, ...extra } });

describe("Stitch adapter contract (FIXTURES, no live calls)", () => {
  it("is blocked under the ₹0 cap because its price is unknown", async () => {
    const { b, calls } = await make({ budgetInr: 0 });
    const { receipts } = await b.run([uiReq(0)], { signal: new AbortController().signal, onEvent: () => undefined, consented: ["ui-variants.stitch"] });
    expect(receipts[0]!.outcome).toBe("skipped");
    expect(receipts[0]!.decision.considered[0]!.reason).toBe("ui-variants.stitch has an unknown price, so it is blocked under the ₹0 cap.");
    expect(calls).toEqual([]);
  });

  it("is unavailable without a key and never fakes a result", async () => {
    const { b, calls } = await make({ budgetInr: 50, key: undefined });
    const [d] = await b.plan([uiReq(50)]);
    expect(d!.considered[0]!.reason).toBe("ui-variants.stitch is unavailable: no Stitch API key is connected");
    expect(calls).toEqual([]);
  });

  it("asks consent with the brief and ceiling, then quarantines HTML and stores validated images", async () => {
    const { b, calls, net } = await make({ budgetInr: 50 });
    const ev = events();
    const first = await b.run([uiReq(50)], { signal: new AbortController().signal, onEvent: ev.onEvent, consented: [] });
    expect(first.receipts[0]!.outcome).toBe("skipped");
    expect(ev.list.find((e) => e.kind === "consent_needed")).toMatchObject({ adapterId: "ui-variants.stitch", leavesDevice: [`approved brief (${BRIEF.length} characters)`], ceilingInr: 50, why: "sends data to stitch.googleapis.com; price unknown, ceiling ₹50" });
    expect(calls).toEqual([]);
    const second = await b.run([uiReq(50)], { signal: new AbortController().signal, onEvent: () => undefined, consented: ["ui-variants.stitch"] });
    const r = second.receipts[0]!;
    expect(r.outcome).toBe("ok");
    expect(calls).toEqual([`generate:${BRIEF}`, "variants:s1:1"]);
    expect([...new Set(second.artifacts.map((a) => a.mediaType))].sort()).toEqual([QUARANTINED_HTML, "image/png"]);
    expect(second.artifacts.some((a) => a.mediaType === "text/html")).toBe(false);
    expect(r.usage.feeInr).toBeNull();
    expect(r.usage.modelRequests).toBe(2);
    expect(r.leftDevice).toEqual(["stitch.googleapis.com"]);
    expect(JSON.stringify(r)).not.toContain("SECRET");
    expect(net.fetched.length).toBe(4);
  });

  it("does not double charge when the same approved brief is retried", async () => {
    const { b, calls } = await make({ budgetInr: 100 });
    const opts = { signal: new AbortController().signal, onEvent: () => undefined, consented: ["ui-variants.stitch"] };
    await b.run([uiReq(50)], opts);
    expect(b.spentInr()).toBe(50);
    const again = await b.run([uiReq(50, { nonce: 2 }, "ui-again")], opts);
    expect(again.receipts[0]!.outcome).toBe("ok");
    expect(again.receipts[0]!.limitations).toContain("Reused the earlier Stitch result; no second request was sent.");
    expect(calls.filter((c) => c.startsWith("generate")).length).toBe(1);
  });

  it("counts an unknown fee as the full ceiling so the budget cannot be exceeded", async () => {
    const { b, calls } = await make({ budgetInr: 50 });
    const opts = { signal: new AbortController().signal, onEvent: () => undefined, consented: ["ui-variants.stitch"] };
    await b.run([uiReq(50)], opts);
    const next = await b.run([uiReq(50, { nonce: 3 }, "ui-3")], opts);
    expect(next.receipts[0]!.outcome).toBe("skipped");
    expect(next.receipts[0]!.decision.considered[0]!.reason).toBe("ui-variants.stitch has an unknown price, so it is blocked under the ₹0 cap.");
    expect(calls.filter((c) => c.startsWith("generate")).length).toBe(1);
  });

  it("cancels a hanging generation without retrying and flags the charge as unconfirmed", async () => {
    const { b, calls } = await make({ budgetInr: 50, hang: true });
    const ac = new AbortController();
    const { receipts } = await b.run([uiReq(50)], { signal: ac.signal, onEvent: (e) => void (e.kind === "started" && setTimeout(() => ac.abort(), 20)), consented: ["ui-variants.stitch"] });
    expect(receipts[0]!.outcome).toBe("cancelled");
    expect(receipts[0]!.limitations).toContain("Cancelled ui-variants.stitch; any charge is unconfirmed.");
    expect(calls.length).toBe(1);
  });

  it("refuses unsafe hosts, private addresses, redirects to them, oversize bodies and wrong MIME", async () => {
    const policy = { allowedHosts: ["googleusercontent.com", "storage.googleapis.com"], allowedMime: ["image/png"], maxBytes: 8, deadlineMs: 2000 };
    const s = new AbortController().signal;
    await expect(safeDownload("http://lh3.googleusercontent.com/a.png", policy, s, fixtureNet({}))).rejects.toThrow("refused non-HTTPS URL");
    await expect(safeDownload("https://evil.example/a.png", policy, s, fixtureNet({}))).rejects.toThrow("refused host evil.example");
    await expect(safeDownload("https://lh3.googleusercontent.com/a.png", policy, s, fixtureNet({}, { "lh3.googleusercontent.com": "10.0.0.5" }))).rejects.toThrow("private or reserved address");
    const redirect = fixtureNet({ "https://lh3.googleusercontent.com/r.png": { status: 302, location: "https://metadata.googleusercontent.com/x" } }, { "metadata.googleusercontent.com": "169.254.169.254" });
    await expect(safeDownload("https://lh3.googleusercontent.com/r.png", policy, s, redirect)).rejects.toThrow("private or reserved address");
    const offsite = fixtureNet({ "https://lh3.googleusercontent.com/r.png": { status: 302, location: "https://attacker.test/x.png" } });
    await expect(safeDownload("https://lh3.googleusercontent.com/r.png", policy, s, offsite)).rejects.toThrow("refused host attacker.test");
    await expect(safeDownload("https://lh3.googleusercontent.com/big.png", policy, s, fixtureNet({ "https://lh3.googleusercontent.com/big.png": { type: "image/png", body: PNG } }))).rejects.toThrow("exceeded the 8 byte cap");
    await expect(safeDownload("https://lh3.googleusercontent.com/d.png", policy, s, fixtureNet({ "https://lh3.googleusercontent.com/d.png": { type: "image/png", body: PNG, length: 99 } }))).rejects.toThrow("over the 8 byte cap");
    await expect(safeDownload("https://lh3.googleusercontent.com/h.png", policy, s, fixtureNet({ "https://lh3.googleusercontent.com/h.png": { type: "text/html", body: "<x>" } }))).rejects.toThrow('refused content type "text/html"');
    expect(["127.0.0.1", "192.168.1.4", "::1", "fd00::1", "::ffff:10.1.1.1", "100.64.0.1"].every(isPrivateAddress)).toBe(true);
    expect(isPrivateAddress("142.250.1.1")).toBe(false);
  });
});

describe.skipIf(process.env.INTENTOS_STITCH_LIVE !== "1" || !process.env.STITCH_API_KEY)("Stitch live (opt-in; BLOCKED here: no STITCH_API_KEY)", () => {
  it("generates one real screen within the ceiling you set", async () => {
    const ceiling = Number(process.env.INTENTOS_STITCH_CEILING_INR ?? 0);
    const { dir } = await tempDir("stitch-live");
    const b = await createBroker({ dataDir: dir, allowRemote: true, budgetInr: ceiling });
    const { receipts } = await b.run([uiReq(ceiling, { variants: 0 })], { signal: new AbortController().signal, onEvent: () => undefined, consented: ["ui-variants.stitch"] });
    expect(receipts[0]!.outcome).toBe("ok");
    await b.dispose();
  }, 240_000);
});

