import { handlePlaytest } from "@intentos/edge";
import type { Env } from "./env";
import { errorResponse, HttpError, json, readBody, readJson } from "./http";
import { speak, transcribe } from "./audio";
import type { AiRun } from "./intent";
import { createEngineProbe, intentRunner } from "./intent-backend";
import { refine } from "./refine";
import { geminiKey } from "./gemini";
import type { EngineId } from "../../shared/contract";
import { readReference, REFERENCE_LIMITS } from "./reference";
import { leaderboard, logRun, runRow, storeConfig } from "./store";
import { audioContentType, LIMITS, parseRefineRequest, parseSpeakRequest } from "./validate";

type Handler = (req: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

const aiRun = (env: Env): AiRun => (model, input) => (env.AI.run as (m: string, i: unknown) => Promise<unknown>)(model, input);

const probeEngines = createEngineProbe();

function requireProvider(req: Request, env: Env, provider: EngineId): void {
  if (req.headers.get("x-intentos-provider") !== provider) throw new HttpError(403, "Confirm the selected provider first.");
  if (provider === "cloud" && (env.ALLOW_WORKERS_AI !== "true" || !env.AI)) throw new HttpError(503, "Workers AI disabled by operator.");
  if (provider === "local" && !env.INTENT_ENDPOINT_URL?.trim()) throw new HttpError(503, "Tunnel unavailable. No cloud fallback.");
  if (provider === "gemini" && !geminiKey(env)) throw new HttpError(503, "Gemini is not set up on this server.");
}

/** Voice goes to ElevenLabs when its key is set, else Workers AI. Either way the user confirmed first. */
function requireVoice(req: Request, env: Env): void {
  if (req.headers.get("x-intentos-provider") !== "cloud") throw new HttpError(403, "Confirm the selected provider first.");
  const elevenlabs = Boolean(env.ELEVENLABS_API_KEY?.trim());
  const workersAi = env.ALLOW_WORKERS_AI === "true" && Boolean(env.AI);
  if (!elevenlabs && !workersAi) throw new HttpError(503, "Voice is disabled by the operator.");
}

const routes: Record<string, { method: string; handler: Handler }> = {
  "/api/refine": {
    method: "POST",
    handler: async (req, env, ctx) => {
      const body = parseRefineRequest(await readJson(req, LIMITS.refineBodyBytes));
      requireProvider(req, env, body.engine ?? "cloud");
      const { report, diagnostics } = await refine(intentRunner(env, aiRun(env), body.engine ?? "cloud"), body);
      if (req.headers.get("x-intentos-leaderboard") === "publish") {
        ctx.waitUntil(logRun(storeConfig(env), runRow(body.name, report)).catch(() => console.error("log failed")));
      }
      return json(report, 200, { "x-intentos-diagnostics": JSON.stringify(diagnostics).replace(/[^\x20-\x7e]/g, "?") });
    },
  },
  "/api/transcribe": {
    method: "POST",
    handler: async (req, env) => {
      const format = audioContentType(req);
      requireVoice(req, env);
      const audio = await readBody(req, LIMITS.audioBytes);
      const header = String.fromCharCode(...audio.subarray(0, 12));
      const valid = format === "audio/wav"
        ? header.startsWith("RIFF") && header.slice(8) === "WAVE"
        : header.startsWith("\x1a\x45\xdf\xa3");
      if (!valid) throw new HttpError(415, "Audio header does not match its type.");
      return json(await transcribe(aiRun(env), audio, format, { env }));
    },
  },
  "/api/speak": {
    method: "POST",
    handler: async (req, env) => {
      const { text } = parseSpeakRequest(await readJson(req, LIMITS.speakBodyBytes));
      requireVoice(req, env);
      const speech = await speak(aiRun(env), text, { env });
      return new Response(speech.audio, { headers: { "content-type": speech.contentType, "cache-control": "no-store", "x-intentos-voice": speech.provider } });
    },
  },
  "/api/reference": {
    method: "POST",
    handler: async (req) => {
      const body = (await readJson(req, REFERENCE_LIMITS.bodyBytes)) as { url?: unknown } | null;
      if (!body || typeof body.url !== "string" || !body.url.trim() || body.url.length > 2000) throw new HttpError(400, "url must be a non-empty string");
      if (req.headers.get("x-intentos-reference") !== "consented") throw new HttpError(403, "Confirm reading the link first.");
      return json(await readReference(body.url));
    },
  },
  "/api/engines": {
    method: "GET",
    handler: async (_req, env) => json(await probeEngines(env)),
  },
  "/api/leaderboard": {
    method: "GET",
    handler: async (_req, env) => json(await leaderboard(storeConfig(env))),
  },
};

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const playtest = await handlePlaytest(req, env, ctx);
    if (playtest) return playtest;
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) {
      if (env.ASSETS) return env.ASSETS.fetch(req);
      return new Response("Web app not built. Run the web build to create web/dist.", { status: 404 });
    }
    const route = routes[url.pathname];
    if (!route) return errorResponse(404, "Not found");
    if (req.method !== route.method) {
      const res = errorResponse(405, `Method not allowed; use ${route.method}`);
      res.headers.set("allow", route.method);
      return res;
    }
    try {
      if(req.method==="POST"){
        const origin = req.headers.get("origin");
        if ((origin !== null && origin !== url.origin) || req.headers.get("sec-fetch-site") === "cross-site") return errorResponse(403,"Use the app directly.");
        const ip=req.headers.get("cf-connecting-ip");
        if(ip && !env.REFINE_LIMIT)return errorResponse(503,"Usage guard unavailable");
        if(env.REFINE_LIMIT){
          const gate=await env.REFINE_LIMIT.limit({key:ip??"development"});
          if(!gate.success)return errorResponse(429,"Too many requests. Please wait a minute.");
        }
      }
      return await route.handler(req, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e.status, e.message);
      console.error("request failed", url.pathname);
      return errorResponse(500, "Internal error");
    }
  },
} satisfies ExportedHandler<Env>;

export { PlaytestRoom } from "@intentos/edge";

