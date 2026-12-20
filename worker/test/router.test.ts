import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";

const env = { ALLOW_WORKERS_AI: "true", AI: { run: async () => ({ response: "{}" }) } } as unknown as Env;
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const call = (path: string, init?: RequestInit) => worker.fetch(new Request("http://x" + path, init) as never, env, ctx);

describe("router", () => {
  it("rejects wrong methods with 405 and Allow", async () => {
    const res = await call("/api/refine");
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(await res.json()).toEqual({ error: "Method not allowed; use POST" });
  });

  it("returns 404 JSON for unknown api routes", async () => {
    const res = await call("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("rejects bad JSON, wrong content type and oversized bodies", async () => {
    const post = (body: string, type = "application/json") => call("/api/refine", { method: "POST", headers: { "content-type": type }, body });
    expect((await post("{bad")).status).toBe(400);
    expect(await (await post("{bad")).json()).toEqual({ error: "Body is not valid JSON" });
    expect((await post("{}", "text/plain")).status).toBe(415);
    const big = await post(JSON.stringify({ name: "a", transcript: "x".repeat(40000) }));
    expect(big.status).toBe(413);
  });

  it("rejects transcribe without an audio content type", async () => {
    const res = await call("/api/transcribe", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" });
    expect(res.status).toBe(415);
  });

  it("returns an empty leaderboard without Supabase secrets", async () => {
    const res = await call("/api/leaderboard");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("lists engines with Local unavailable when no endpoint is set", async () => {
    const res = await call("/api/engines");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      cloud: { available: true, label: "Cloud: Qwen 3.8 27B on Workers AI" },
      local: { available: false, label: "Local: fine-tuned Qwen3-4B (via Cloudflare Tunnel)" },
      gemini: { available: false, label: "Gemini on Google AI Studio", via: null },
      voice: { available: true, provider: "workers-ai" },
    });
  });

  it("rejects local refine when no endpoint is set", async () => {
    const res = await call("/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json", "x-intentos-provider": "local" },
      body: JSON.stringify({ name: "a", transcript: "swarm it", engine: "local" }),
    });
    expect(res.status).toBe(503);
  });

  it("rejects an unknown engine with 400", async () => {
    const res = await call("/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json", "x-intentos-provider": "cloud" },
      body: JSON.stringify({ name: "a", transcript: "swarm it", engine: "gpu" }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'engine must be "cloud", "local", "rules" or "gemini"' });
  });

  it("returns a fallback report when the model gives empty output", async () => {
    const res = await call("/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json", "x-intentos-provider": "cloud" },
      body: JSON.stringify({ name: "a", transcript: "swarm it" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { transcript: string; xqc: { total: number } };
    expect(body.transcript).toBe("swarm it");
    expect(body.xqc.total).toBe(1);
  });
});

it("rejects over-budget inference before reading the request body",async()=>{
 const response=await worker.fetch(new Request("https://x/api/refine",{method:"POST"}) as never,
 {...env,REFINE_LIMIT:{limit:async()=>({success:false})}},ctx);
 expect(response.status).toBe(429);
});

it("enforces provider approval, source and operator controls before inference", async () => {
  let calls = 0;
  const guarded = { ...env, AI: { run: async () => { calls++; throw new Error("sensitive"); } } } as unknown as Env;
  const post = (provider: string, engine: string, origin = "https://x", enabled = "true") =>
    worker.fetch(new Request("https://x/api/refine", {
      method: "POST", headers: { origin, "content-type": "application/json", "x-intentos-provider": provider },
      body: JSON.stringify({ name: "a", transcript: "build a website", engine }),
    }) as never, { ...guarded, ALLOW_WORKERS_AI: enabled }, ctx);
  expect((await post("", "cloud")).status).toBe(403);
  expect((await post("local", "cloud")).status).toBe(403);
  expect((await post("cloud", "cloud", "https://other")).status).toBe(403);
  expect((await post("cloud", "cloud", "https://x", "false")).status).toBe(503);
  const rules = await post("rules", "rules", "https://x", "false");
  expect(rules.status).toBe(200);
  expect(JSON.parse(rules.headers.get("x-intentos-diagnostics")!)).toMatchObject({ attempts: 0, fallback: false });
  expect(calls).toBe(0);
  const failed = await post("cloud", "cloud");
  expect(calls).toBe(2);
  expect(failed.headers.get("x-intentos-diagnostics")).not.toContain("sensitive");
});

it("rejects mislabeled audio and ambiguous media types", async () => {
  expect((await call("/api/transcribe", { method: "POST", headers: { "x-intentos-provider": "cloud", "content-type": "audio/wav" }, body: "text" })).status).toBe(415);
  expect((await call("/api/refine", { method: "POST", headers: { "content-type": "text/plain;type=application/json" }, body: "{}" })).status).toBe(415);
});

it("reference reader requires consent, validates input and never fetches Figma or private hosts", async () => {
  const post = (body: unknown, consent = true) => call("/api/reference", { method: "POST", headers: { "content-type": "application/json", ...(consent ? { "x-intentos-reference": "consented" } : {}) }, body: JSON.stringify(body) });
  expect((await post({ url: "https://www.figma.com/design/abc/X" }, false)).status).toBe(403);
  expect((await post({ url: "" })).status).toBe(400);
  expect((await post({ url: 42 })).status).toBe(400);
  const figma = await post({ url: "https://www.figma.com/design/abc/X" });
  expect(figma.status).toBe(200);
  expect(((await figma.json()) as { kind: string }).kind).toBe("figma");
  expect((await post({ url: "http://127.0.0.1/admin" })).status).toBe(400);
});

