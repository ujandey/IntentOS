import { PROVIDER_TIMEOUT_MS, providerRoute, type ProviderEnv, type Via } from "./providers";

export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export interface GeminiRequest {
  system: string;
  parts: GeminiPart[];
  schema?: Record<string, unknown>;
  maxOutputTokens: number;
  temperature: number;
}

export interface GeminiResult {
  text: string;
  promptTokens: number;
  completionTokens: number;
  model: string;
  via: Via;
  schemaDropped: boolean;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  promptFeedback?: { blockReason?: string };
}

export class GeminiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const geminiKey = (env: ProviderEnv) => env.GEMINI_API_KEY?.trim() || undefined;
export const geminiModel = (env: ProviderEnv) => env.GEMINI_MODEL?.trim() || GEMINI_DEFAULT_MODEL;

function generationConfig(req: GeminiRequest, strict: boolean): Record<string, unknown> {
  const config: Record<string, unknown> = { maxOutputTokens: req.maxOutputTokens, temperature: req.temperature, responseMimeType: "application/json" };
  if (strict) {
    if (req.schema) config.responseJsonSchema = req.schema;
    config.thinkingConfig = { thinkingLevel: "MINIMAL" };
  }
  return config;
}

/**
 * Calls generateContent. Google's docs disagree on the structured-output field names, so a 400 on the strict request
 * is retried once with only the JSON mime type; callers still validate the parsed result.
 */
export async function geminiGenerate(env: ProviderEnv, req: GeminiRequest, model = geminiModel(env), fetchImpl: typeof fetch = fetch): Promise<GeminiResult> {
  const key = geminiKey(env);
  if (!key) throw new GeminiError("GEMINI_API_KEY is not set", 503);
  const route = providerRoute(env, "google-ai-studio", key, `/v1beta/models/${encodeURIComponent(model)}:generateContent`);

  const send = async (strict: boolean) =>
    fetchImpl(route.url, {
      method: "POST",
      headers: { ...route.headers, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: req.parts }],
        generationConfig: generationConfig(req, strict),
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

  let res = await send(true);
  let schemaDropped = false;
  if (res.status === 400) {
    console.warn("Gemini rejected the strict request, retrying without schema", (await res.text()).slice(0, 300));
    res = await send(false);
    schemaDropped = true;
  }
  if (!res.ok) throw new GeminiError(`Gemini returned ${res.status}: ${(await res.text()).slice(0, 200)}`, res.status);

  const out = (await res.json()) as GeminiResponse;
  if (out.promptFeedback?.blockReason) throw new GeminiError(`Gemini blocked the request: ${out.promptFeedback.blockReason}`, 422);
  const text = (out.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  return {
    text,
    promptTokens: out.usageMetadata?.promptTokenCount ?? 0,
    completionTokens: out.usageMetadata?.candidatesTokenCount ?? 0,
    model,
    via: route.via,
    schemaDropped,
  };
}

