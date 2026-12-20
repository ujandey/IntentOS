import type {
  ApiError,
  EnginesResponse,
  IntentReport,
  LeaderboardRow,
  RefineRequest,
  ReferenceReport,
  SpeakRequest,
  TranscribeResponse,
} from "../../shared/contract";

async function errorFrom(res: Response): Promise<Error> {
  try {
    const body = (await res.json()) as Partial<ApiError>;
    if (body.error) return new Error(body.error);
  } catch {
    /* non-JSON error body */
  }
  return new Error(`Request failed (${res.status})`);
}

async function call(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, redirect: "error" });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  if (!res.ok) throw await errorFrom(res);
  return res;
}

export async function refine(req: RefineRequest, publish = false): Promise<IntentReport> {
  const provider = req.engine ?? "cloud";
  const destination = provider === "local" ? "the operator model via Cloudflare" : provider === "gemini" ? "Google Gemini via the Cloudflare Worker" : "Cloudflare Workers AI";
  if (provider === "rules" ? !window.confirm("Send text and answers to the Cloudflare Worker for rule matching without AI?") : !window.confirm("Send this request and answers to " + destination + " for up to two attempts? Provider charges may apply.")) throw new Error("Request cancelled.");
  const res = await call("/api/refine", {
    method: "POST",
    headers: { "content-type": "application/json", "x-intentos-provider": provider, "x-intentos-leaderboard": publish ? "publish" : "private" },
    body: JSON.stringify(req),
  });
  return res.json();
}

export async function transcribe(audio: Blob): Promise<TranscribeResponse> {
  if (!window.confirm("Send this recording to the voice provider (ElevenLabs or Cloudflare Workers AI, whichever this server uses) for transcription? Provider charges may apply.")) throw new Error("Upload cancelled.");
  const res = await call("/api/transcribe", {
    method: "POST",
    headers: { "x-intentos-provider": "cloud", "content-type": audio.type || "audio/webm" },
    body: audio,
  });
  return res.json();
}

export async function speak(req: SpeakRequest): Promise<Blob> {
  if (!window.confirm("Send this text to the voice provider (ElevenLabs or Cloudflare Workers AI, whichever this server uses) to read aloud? Provider charges may apply.")) throw new Error("Speech cancelled.");
  const res = await call("/api/speak", {
    method: "POST",
    headers: { "content-type": "application/json", "x-intentos-provider": "cloud" },
    body: JSON.stringify(req),
  });
  return res.blob();
}

export async function leaderboard(): Promise<LeaderboardRow[]> {
  const res = await call("/api/leaderboard");
  return res.json();
}

export async function engines(): Promise<EnginesResponse> {
  const res = await call("/api/engines");
  return res.json();
}

export async function readReference(url: string): Promise<ReferenceReport> {
  if (!window.confirm("Let the Intentos Worker open this link once to read its colours, fonts and topic? Nothing is stored.")) throw new Error("Cancelled.");
  const res = await call("/api/reference", {
    method: "POST",
    headers: { "content-type": "application/json", "x-intentos-reference": "consented" },
    body: JSON.stringify({ url }),
  });
  return res.json();
}

