import { describe, expect, it } from "vitest";
import { speak, transcribe } from "../src/audio";
import type { ProviderEnv } from "../src/providers";

const audio = new Uint8Array([1, 2, 3]);
const whisperRun = async (model: string) => {
  if (model.includes("whisper")) return { text: "hello from whisper", transcription_info: { language: "en" } };
  return new Uint8Array([9, 9]);
};

function fakeFetch(respond: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url, init);
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("transcribe", () => {
  it("uses Whisper when no ElevenLabs key is set", async () => {
    const f = fakeFetch(() => new Response("{}"));
    const r = await transcribe(whisperRun, audio, "audio/webm", { env: {}, fetchImpl: f.impl });
    expect(r).toEqual({ text: "hello from whisper", language: "en", provider: "workers-ai" });
    expect(f.calls).toHaveLength(0);
  });

  it("sends audio to ElevenLabs Scribe directly when a key is set", async () => {
    const f = fakeFetch(() => Response.json({ text: "मुझे एक वेबसाइट चाहिए", language_code: "hin" }));
    const r = await transcribe(whisperRun, audio, "audio/webm", { env: { ELEVENLABS_API_KEY: "k1" }, fetchImpl: f.impl });
    expect(r).toEqual({ text: "मुझे एक वेबसाइट चाहिए", language: "hi", provider: "elevenlabs" });
    expect(f.calls[0]!.url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect((f.calls[0]!.init.headers as Record<string, string>)["xi-api-key"]).toBe("k1");
    const form = f.calls[0]!.init.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v2");
    expect((form.get("file") as File).name).toBe("speech.webm");
  });

  it("falls back to Whisper when ElevenLabs fails", async () => {
    const f = fakeFetch(() => new Response("quota", { status: 429 }));
    const r = await transcribe(whisperRun, audio, "audio/wav", { env: { ELEVENLABS_API_KEY: "k1" }, fetchImpl: f.impl });
    expect(r.provider).toBe("workers-ai");
    expect(f.calls).toHaveLength(1);
  });
});

describe("speak", () => {
  const gateway: ProviderEnv = { ELEVENLABS_API_KEY: "k2", CF_ACCOUNT_ID: "acct", AI_GATEWAY_ID: "gw", AI_GATEWAY_TOKEN: "t0k" };

  it("routes ElevenLabs speech through AI Gateway when configured", async () => {
    const f = fakeFetch(() => new Response(new Uint8Array([7, 7, 7])));
    const s = await speak(whisperRun, "Your prompt is ready.", { env: gateway, fetchImpl: f.impl });
    expect(s.provider).toBe("elevenlabs");
    expect(f.calls[0]!.url).toBe("https://gateway.ai.cloudflare.com/v1/acct/gw/elevenlabs/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb/stream?output_format=mp3_44100_128");
    const headers = f.calls[0]!.init.headers as Record<string, string>;
    expect(headers["xi-api-key"]).toBe("k2");
    expect(headers["cf-aig-authorization"]).toBe("Bearer t0k");
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ text: "Your prompt is ready.", model_id: "eleven_flash_v2_5" });
    expect(new Uint8Array(await new Response(s.audio).arrayBuffer())).toEqual(new Uint8Array([7, 7, 7]));
  });

  it("falls back to Aura-2 when ElevenLabs fails, and uses Aura-2 without a key", async () => {
    const f = fakeFetch(() => new Response("down", { status: 503 }));
    expect((await speak(whisperRun, "hi", { env: gateway, fetchImpl: f.impl })).provider).toBe("workers-ai");
    expect((await speak(whisperRun, "hi", { env: {} })).provider).toBe("workers-ai");
  });
});

