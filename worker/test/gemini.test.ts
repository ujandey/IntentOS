import { describe, expect, it } from "vitest";
import { chatBody, readModelOutput } from "../src/intent";
import { intentRunner } from "../src/intent-backend";

const lexicon = { hits: [], total: 0 } as never;
const draft = { goal: "Build a site", said: [], inferred: [], suggested: [], unknowns: [], question: null, prompt: "Build a site." };
const geminiOk = {
  candidates: [{ content: { parts: [{ text: "thinking...", thought: true }, { text: JSON.stringify(draft) }] } }],
  usageMetadata: { promptTokenCount: 321, candidatesTokenCount: 45 },
};
const workersAi = async () => ({ response: JSON.stringify({ ...draft, goal: "from workers ai" }) });

function fakeFetch(...responses: Response[]) {
  const calls: { url: string; body: Record<string, any>; headers: Record<string, string> }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string), headers: init.headers as Record<string, string> });
    return responses.shift() ?? new Response("exhausted", { status: 500 });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("Gemini engine", () => {
  it("sends a generateContent request through AI Gateway and maps the answer", async () => {
    const f = fakeFetch(Response.json(geminiOk));
    const env = { GEMINI_API_KEY: "gk", CF_ACCOUNT_ID: "acct", AI_GATEWAY_ID: "gw", AI_GATEWAY_TOKEN: "tok" };
    const r = await intentRunner(env, workersAi, "gemini", f.impl)(chatBody("make me a site", lexicon, []));
    const call = f.calls[0]!;
    expect(call.url).toBe("https://gateway.ai.cloudflare.com/v1/acct/gw/google-ai-studio/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect(call.headers["x-goog-api-key"]).toBe("gk");
    expect(call.headers["cf-aig-authorization"]).toBe("Bearer tok");
    expect(call.body.systemInstruction.parts[0].text).toMatch(/^Turn a user's request/);
    expect(call.body.contents[0].parts[0].text).toContain("make me a site");
    expect(call.body.generationConfig).toMatchObject({ responseMimeType: "application/json", maxOutputTokens: 1200, thinkingConfig: { thinkingLevel: "MINIMAL" } });
    expect(call.body.generationConfig.responseJsonSchema.required).toContain("prompt");
    expect(r.engine).toBe("gemini");
    expect(r.source).toBe("gemini:gemini-3.5-flash-lite via ai-gateway");
    const parsed = readModelOutput(r.out, r.source, r.engine);
    expect(parsed.parsed).toEqual(draft);
    expect([parsed.promptTokens, parsed.completionTokens]).toEqual([321, 45]);
  });

  it("retries once without schema or thinking config when Gemini rejects the request", async () => {
    const f = fakeFetch(new Response("INVALID_ARGUMENT", { status: 400 }), Response.json(geminiOk));
    const r = await intentRunner({ GEMINI_API_KEY: "gk", GEMINI_MODEL: "gemini-helium" }, workersAi, "gemini", f.impl)(chatBody("x", lexicon, []));
    expect(f.calls.map((c) => c.url)).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent",
    ]);
    expect(f.calls[1]!.body.generationConfig).toEqual({ maxOutputTokens: 1200, temperature: 0.2, responseMimeType: "application/json" });
    expect(r.source).toBe("gemini:gemini-helium via direct (schema dropped)");
  });

  it("falls back to Workers AI when Gemini fails or no key is set, if the operator enabled Workers AI", async () => {
    const down = fakeFetch(new Response("quota", { status: 429 }));
    const failed = await intentRunner({ GEMINI_API_KEY: "gk", ALLOW_WORKERS_AI: "true" }, workersAi, "gemini", down.impl)(chatBody("x", lexicon, []));
    expect(failed.engine).toBe("cloud");
    const none = fakeFetch();
    const noKey = await intentRunner({ ALLOW_WORKERS_AI: "true" }, workersAi, "gemini", none.impl)(chatBody("x", lexicon, []));
    expect(noKey.engine).toBe("cloud");
    expect(none.calls).toHaveLength(0);
  });

  it("never falls back to Workers AI when the operator has not enabled it", async () => {
    const down = fakeFetch(new Response("quota", { status: 429 }));
    await expect(intentRunner({ GEMINI_API_KEY: "gk" }, workersAi, "gemini", down.impl)(chatBody("x", lexicon, []))).rejects.toThrow("Gemini unavailable");
  });
});

