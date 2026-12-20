import type { Language, TranscribeResponse, VoiceProvider } from "../../shared/contract";
import { HttpError } from "./http";
import { detectLanguage } from "./language";
import type { AiRun } from "./intent";
import { PROVIDER_TIMEOUT_MS, providerRoute, type ProviderEnv } from "./providers";

export const STT_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const TTS_MODEL = "@cf/deepgram/aura-2-en";
export const ELEVENLABS_DEFAULT_VOICE = "JBFqnCBsd6RMkjVDRZzb";
export const ELEVENLABS_DEFAULT_TTS_MODEL = "eleven_flash_v2_5";
export const ELEVENLABS_DEFAULT_STT_MODEL = "scribe_v2";

export interface VoiceDeps {
  env: ProviderEnv;
  fetchImpl?: typeof fetch;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(bin);
}

export function resolveLanguage(text: string, whisperLanguage: string | undefined): Language {
  const fromText = detectLanguage(text);
  if (fromText !== "en") return fromText;
  return whisperLanguage === "hi" ? "hinglish" : "en";
}

interface WhisperOutput {
  text?: string;
  transcription_info?: { language?: string };
}

async function whisper(run: AiRun, audio: Uint8Array): Promise<TranscribeResponse> {
  const out = (await run(STT_MODEL, { audio: toBase64(audio) })) as WhisperOutput;
  const text = (out.text ?? "").trim();
  return { text, language: resolveLanguage(text, out.transcription_info?.language), provider: "workers-ai" };
}

interface ScribeOutput {
  text?: string;
  language_code?: string;
}

async function scribe(key: string, audio: Uint8Array, contentType: string, deps: VoiceDeps): Promise<TranscribeResponse> {
  const route = providerRoute(deps.env, "elevenlabs", key, "/v1/speech-to-text");
  const form = new FormData();
  form.append("model_id", deps.env.ELEVENLABS_STT_MODEL?.trim() || ELEVENLABS_DEFAULT_STT_MODEL);
  form.append("file", new Blob([audio], { type: contentType }), contentType === "audio/wav" ? "speech.wav" : "speech.webm");
  const res = await (deps.fetchImpl ?? fetch)(route.url, { method: "POST", headers: route.headers, body: form, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`ElevenLabs speech-to-text returned ${res.status}`);
  const out = (await res.json()) as ScribeOutput;
  const text = (out.text ?? "").trim();
  const lang = out.language_code === "hin" ? "hi" : out.language_code;
  return { text, language: resolveLanguage(text, lang), provider: "elevenlabs" };
}

export async function transcribe(run: AiRun, audio: Uint8Array, contentType = "audio/webm", deps?: VoiceDeps): Promise<TranscribeResponse> {
  if (audio.byteLength === 0) throw new HttpError(400, "Audio body is empty");
  const key = deps?.env.ELEVENLABS_API_KEY?.trim();
  if (key && deps) {
    try {
      return await scribe(key, audio, contentType, deps);
    } catch (e) {
      console.warn("ElevenLabs speech-to-text failed, using Whisper", e instanceof Error ? e.message : e);
    }
  }
  return whisper(run, audio);
}

export interface SpeechAudio {
  audio: ReadableStream | Uint8Array;
  contentType: string;
  provider: VoiceProvider;
}

async function aura(run: AiRun, text: string): Promise<SpeechAudio> {
  const out = await run(TTS_MODEL, { text });
  const audio = out instanceof ReadableStream || out instanceof Uint8Array ? out : out instanceof ArrayBuffer ? new Uint8Array(out) : null;
  if (!audio) throw new Error("Unexpected text-to-speech output");
  return { audio, contentType: "audio/mpeg", provider: "workers-ai" };
}

async function elevenlabs(key: string, text: string, deps: VoiceDeps): Promise<SpeechAudio> {
  const voice = deps.env.ELEVENLABS_VOICE_ID?.trim() || ELEVENLABS_DEFAULT_VOICE;
  const route = providerRoute(deps.env, "elevenlabs", key, `/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_128`);
  const res = await (deps.fetchImpl ?? fetch)(route.url, {
    method: "POST",
    headers: { ...route.headers, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: deps.env.ELEVENLABS_TTS_MODEL?.trim() || ELEVENLABS_DEFAULT_TTS_MODEL }),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok || !res.body) throw new Error(`ElevenLabs text-to-speech returned ${res.status}`);
  return { audio: res.body, contentType: "audio/mpeg", provider: "elevenlabs" };
}

export async function speak(run: AiRun, text: string, deps?: VoiceDeps): Promise<SpeechAudio> {
  const key = deps?.env.ELEVENLABS_API_KEY?.trim();
  if (key && deps) {
    try {
      return await elevenlabs(key, text, deps);
    } catch (e) {
      console.warn("ElevenLabs text-to-speech failed, using Aura-2", e instanceof Error ? e.message : e);
    }
  }
  return aura(run, text);
}

