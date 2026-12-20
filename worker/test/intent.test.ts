import { describe, expect, it } from "vitest";
import { chatBody, extractJson, readModelOutput } from "../src/intent";
import { createEngineProbe, intentRunner, modelsUrl } from "../src/intent-backend";
import { detectLexicon } from "../src/lexicon";

const okBody = { choices: [{ message: { content: '{"goal":"g"}' } }], usage: { prompt_tokens: 3, completion_tokens: 4 } };

function workersAi() {
  const models: string[] = [];
  const run = async (model: string) => {
    models.push(model);
    return { choices: [{ message: { content: '{"goal":"from workers ai"}' } }] };
  };
  return { run, models };
}

describe("intent output parsing", () => {
  it("reads OpenAI-style output with usage and neurons", () => {
    const call = readModelOutput({ ...okBody, usage: { ...okBody.usage, neurons: 12.5 } }, "x");
    expect(call).toEqual({ parsed: { goal: "g" }, rawText: '{"goal":"g"}', promptTokens: 3, completionTokens: 4, neurons: 12.5, source: "x", engine: "cloud" });
  });

  it("reads legacy { response } output that is already an object", () => {
    expect(readModelOutput({ response: { goal: "g" } }).parsed).toEqual({ goal: "g" });
  });

  it("strips think blocks, fences and surrounding prose", () => {
    expect(extractJson('<think>a { b</think>\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":1} hope that helps')).toEqual({ a: 1 });
    expect(extractJson("no json")).toBeUndefined();
  });

  it("disables thinking, caps output and passes lexicon and answers to the model", () => {
    const body = chatBody("swarm it", detectLexicon("swarm it"), [{ questionId: "q1", question: "Backend?", answer: "Supabase" }]);
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(body.max_tokens).toBe(1200);
    const user = (body.messages as { content: string }[])[1]!.content;
    expect(JSON.parse(user)).toMatchObject({ transcript: "swarm it", answers: [{ questionId: "q1", question: "Backend?", answer: "Supabase" }], possibleWorkingStyle: ["Split the work across parallel subagents"] });
  });
});

const ENDPOINT = "https://tunnel.example/v1/chat/completions";
const WORKERS_AI = { out: { choices: [{ message: { content: '{"goal":"from workers ai"}' } }] }, source: "workers-ai:@cf/qwen/qwen3.8-27b", engine: "cloud" };

function recordingFetch(respond: () => Promise<Response> = async () => Response.json(okBody)) {
  const urls: string[] = [];
  const f = (async (url: RequestInfo | URL) => {
    urls.push(String(url));
    return respond();
  }) as typeof fetch;
  return { f, urls };
}

const hang = ((_: RequestInfo | URL, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as typeof fetch;

describe("intentRunner", () => {
  it("uses Workers AI with the configured model for cloud when no endpoint is set", async () => {
    const ai = workersAi();
    const r = await intentRunner({ INTENT_MODEL: "@cf/qwen/qwen3.8-27b" }, ai.run, "cloud")({});
    expect(r).toEqual(WORKERS_AI);
    expect(ai.models).toEqual(["@cf/qwen/qwen3.8-27b"]);
  });

  it("uses Workers AI for cloud even when the endpoint is configured", async () => {
    const ai = workersAi();
    const { f, urls } = recordingFetch();
    const r = await intentRunner({ INTENT_ENDPOINT_URL: ENDPOINT }, ai.run, "cloud", f)({});
    expect(r).toEqual(WORKERS_AI);
    expect(urls).toEqual([]);
  });

  it("refuses local when no endpoint is configured", async () => {
    const ai = workersAi();
    const { f, urls } = recordingFetch();
    await expect(intentRunner({}, ai.run, "local", f)({})).rejects.toThrow();
    expect(ai.models).toEqual([]);
    expect(urls).toEqual([]);
  });

  it("uses the endpoint for local with bearer key and model override", async () => {
    const ai = workersAi();
    let seen: { url: string; auth: string | null; model: unknown } | null = null;
    const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
      seen = { url: String(url), auth: new Headers(init?.headers).get("authorization"), model: JSON.parse(String(init?.body)).model };
      return Response.json(okBody);
    }) as typeof fetch;
    const run = intentRunner({ INTENT_ENDPOINT_URL: ENDPOINT, INTENT_ENDPOINT_KEY: "k", INTENT_ENDPOINT_MODEL: "qwen-small-ft" }, ai.run, "local", f);
    const r = await run({ messages: [] });
    expect(r).toEqual({ out: okBody, source: "endpoint", engine: "local" });
    expect(seen).toEqual({ url: ENDPOINT, auth: "Bearer k", model: "qwen-small-ft" });
    expect(ai.models).toEqual([]);
  });

  it("keeps cloud off when the endpoint errors", async () => {
    const ai = workersAi();
    const { f } = recordingFetch(async () => new Response("bad gateway", { status: 502 }));
    await expect(intentRunner({ INTENT_ENDPOINT_URL: ENDPOINT }, ai.run, "local", f)({})).rejects.toThrow();
    expect(ai.models).toEqual([]);
  });

  it("keeps cloud off when the endpoint times out", async () => {
    const ai = workersAi();
    const started = Date.now();
    await expect(intentRunner({ INTENT_ENDPOINT_URL: ENDPOINT, INTENT_ENDPOINT_TIMEOUT_MS: "50" }, ai.run, "local", hang)({})).rejects.toThrow();
    expect(ai.models).toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("modelsUrl", () => {
  it("derives the models route from the chat endpoint", () => {
    expect(modelsUrl("http://127.0.0.1:8088/v1/chat/completions")).toBe("http://127.0.0.1:8088/v1/models");
    expect(modelsUrl("https://tunnel.example/v1/chat/completions/")).toBe("https://tunnel.example/v1/models");
    expect(modelsUrl("https://tunnel.example/v1")).toBe("https://tunnel.example/v1/models");
    expect(modelsUrl("https://tunnel.example")).toBe("https://tunnel.example/v1/models");
  });
});

describe("engine probe", () => {
  const CLOUD = { available: false, label: "Cloud: Qwen 3.8 27B on Workers AI" };
  const local = (available: boolean) => ({ available, label: "Local: fine-tuned Qwen3-4B (via Cloudflare Tunnel)" });
  const NO_GEMINI = { available: false, label: "Gemini on Google AI Studio", via: null };
  const NO_VOICE = { available: false, provider: null };

  it("reports Local unavailable without fetching when no endpoint is set", async () => {
    const { f, urls } = recordingFetch();
    expect(await createEngineProbe()({}, f)).toEqual({ cloud: CLOUD, local: local(false), gemini: NO_GEMINI, voice: NO_VOICE });
    expect(urls).toEqual([]);
  });

  it("reports Local available when the models route answers", async () => {
    const { f, urls } = recordingFetch(async () => Response.json({ data: [{ id: "m" }] }));
    expect(await createEngineProbe()({ INTENT_ENDPOINT_URL: ENDPOINT }, f)).toEqual({ cloud: CLOUD, local: local(true), gemini: NO_GEMINI, voice: NO_VOICE });
    expect(urls).toEqual(["https://tunnel.example/v1/models"]);
  });

  it("reports Local unavailable on an error status or a network failure", async () => {
    const bad = recordingFetch(async () => new Response("no tunnel", { status: 530 }));
    expect((await createEngineProbe()({ INTENT_ENDPOINT_URL: ENDPOINT }, bad.f)).local).toEqual(local(false));
    const down = recordingFetch(async () => {
      throw new TypeError("connection refused");
    });
    expect((await createEngineProbe()({ INTENT_ENDPOINT_URL: ENDPOINT }, down.f)).local).toEqual(local(false));
  });

  it("reports Gemini by key presence and names the route it will take", async () => {
    const { f, urls } = recordingFetch();
    expect((await createEngineProbe()({ GEMINI_API_KEY: "g" }, f)).gemini).toEqual({ available: true, label: "Gemini on Google AI Studio", via: "direct" });
    expect((await createEngineProbe()({ GEMINI_API_KEY: "g", CF_ACCOUNT_ID: "a", AI_GATEWAY_ID: "gw" }, f)).gemini.via).toBe("ai-gateway");
    expect((await createEngineProbe()({ ELEVENLABS_API_KEY: "e" }, f)).voice).toEqual({ available: true, provider: "elevenlabs" });
    expect((await createEngineProbe()({ ALLOW_WORKERS_AI: "true" }, f)).voice).toEqual({ available: true, provider: "workers-ai" });
    expect(urls).toEqual([]);
  });

  it("gives up after the timeout", async () => {
    const started = Date.now();
    const r = await createEngineProbe({ timeoutMs: 50 })({ INTENT_ENDPOINT_URL: ENDPOINT }, hang);
    expect(r.local).toEqual(local(false));
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("caches the result for the ttl, then checks again", async () => {
    let t = 1000;
    let up = true;
    const { f, urls } = recordingFetch(async () => (up ? Response.json({}) : new Response("", { status: 502 })));
    const probe = createEngineProbe({ ttlMs: 15000, now: () => t });
    const env = { INTENT_ENDPOINT_URL: ENDPOINT };
    expect((await probe(env, f)).local.available).toBe(true);
    up = false;
    t += 14999;
    expect((await probe(env, f)).local.available).toBe(true);
    expect(urls.length).toBe(1);
    t += 1;
    expect((await probe(env, f)).local.available).toBe(false);
    expect(urls.length).toBe(2);
  });

  it("shares one check between concurrent calls and rechecks when the endpoint changes", async () => {
    const { f, urls } = recordingFetch(async () => Response.json({}));
    const probe = createEngineProbe();
    await Promise.all([probe({ INTENT_ENDPOINT_URL: ENDPOINT }, f), probe({ INTENT_ENDPOINT_URL: ENDPOINT }, f)]);
    expect(urls).toEqual(["https://tunnel.example/v1/models"]);
    await probe({ INTENT_ENDPOINT_URL: "http://127.0.0.1:8088/v1/chat/completions" }, f);
    expect(urls).toEqual(["https://tunnel.example/v1/models", "http://127.0.0.1:8088/v1/models"]);
  });
});

