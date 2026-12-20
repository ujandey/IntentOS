import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const assets = { fetch: async (req: Request) => html(`asset ${new URL(req.url).pathname}`) } as unknown as Fetcher;
const env = { AI: { run: async () => ({ response: "{}" }) }, ASSETS: assets } as unknown as Env;
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const call = (path: string, init?: RequestInit) => worker.fetch(new Request("https://intentos.example" + path, init) as never, env, ctx);

describe("playtest mounted in the intentos worker", () => {
  it("serves the host and join pages with the Playtest CSP", async () => {
    for (const path of ["/playtest/", "/playtest/join"]) {
      const res = await call(path);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(`asset ${path}`);
      expect(res.headers.get("content-security-policy")).toContain("connect-src 'self'");
    }
  });

  it("owns room creation and refuses it when the operator code is not configured", async () => {
    const res = await call("/api/rooms", { method: "POST", headers: { origin: "https://intentos.example", "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(503);
  });

  it("rejects cross-origin room calls", async () => {
    const res = await call("/api/rooms", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(403);
  });

  it("leaves the refiner routes and the app shell to the original worker", async () => {
    expect((await call("/api/refine")).status).toBe(405);
    expect(await (await call("/")).text()).toBe("asset /");
    expect((await call("/")).headers.get("content-security-policy")).toBeNull();
  });
});

