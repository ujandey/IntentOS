import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Receipt } from "@intentos/contracts";
import type { EventBus } from "./events";
import type { ProjectStore } from "./store";

export const DEFAULT_VOICE_URL = "https://intentos.piyushnitagartala.workers.dev/api/transcribe";
export const VOICE_MAX_BYTES = 8 * 1024 * 1024;

export interface VoiceOptions {
  url: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const ResultSchema = z.object({ text: z.string().max(8000), language: z.enum(["en", "hi", "hinglish"]).catch("en") });

export function installVoice(app: FastifyInstance, opts: VoiceOptions, bus: EventBus, store: ProjectStore): void {
  const f = opts.fetch ?? fetch;
  const host = new URL(opts.url).host;
  let consented = false;
  if (new URL(opts.url).protocol !== "https:" && !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) throw new Error("voice endpoint must use https");

  app.addContentTypeParser(/^audio\/[a-z0-9.+-]+(;.*)?$/i, { parseAs: "buffer", bodyLimit: VOICE_MAX_BYTES }, (_req, body, done) => done(null, body));

  app.get("/api/voice/consent", async () => ({ consented, destination: host }));
  app.post("/api/voice/consent", async (req) => {
    const body = z.strictObject({ allow: z.boolean() }).parse(req.body);
    consented = body.allow;
    return { consented, destination: host };
  });

  app.post("/api/voice", { bodyLimit: VOICE_MAX_BYTES }, async (req, reply) => {
    const ct = String(req.headers["content-type"] ?? "");
    if (!/^audio\//i.test(ct)) return reply.code(415).send({ error: "send audio only" });
    if (!consented) return reply.code(428).send({ error: "consent needed", destination: host });
    const audio = req.body as Buffer;
    if (!audio || audio.byteLength === 0) return reply.code(400).send({ error: "the recording is empty" });
    if (audio.byteLength > VOICE_MAX_BYTES) return reply.code(413).send({ error: "recording is over 8 MB" });
    const projectId = String((req.query as { projectId?: string }).projectId ?? "");
    const runId = randomUUID();
    const t0 = performance.now();
    bus.emit({ requestId: runId, runId, projectId, phase: "voice", outcome: "started", message: `Sending the recording to ${host}`, quantities: { bytes: audio.byteLength } });
    let outcome: Receipt["outcome"] = "failed";
    let text = "";
    let language = "en";
    let error: string | null = null;
    try {
      const res = await f(opts.url, { method: "POST", headers: { "content-type": ct.split(";")[0]!, "x-intentos-provider": "cloud" }, body: new Uint8Array(audio), signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000), redirect: "error" });
      if (!res.ok) error = `the speech service answered ${res.status}`;
      else {
        const raw = await res.text();
        if (raw.length > 64 * 1024) error = "the speech service sent too much data";
        else {
          const parsed = ResultSchema.safeParse(JSON.parse(raw));
          if (!parsed.success) error = "the speech service sent an unexpected answer";
          else {
            text = parsed.data.text.trim();
            language = parsed.data.language;
            outcome = "ok";
          }
        }
      }
    } catch (e) {
      error = (e as Error).name === "TimeoutError" ? "the speech service did not answer within 30 s" : "could not reach the speech service (are you offline?)";
    }
    const wallMs = Math.round(performance.now() - t0);
    const receipt: Receipt = {
      runId,
      requestId: runId,
      decision: { requestId: runId, chosen: "voice.workers-ai-whisper", considered: [{ adapterId: "voice.workers-ai-whisper", eligible: true, reason: "You allowed sending the recording" }], explanation: "Speech to text on Cloudflare Workers AI (whisper-large-v3-turbo), free quota. Cost class free_remote_quota." },
      outcome,
      artifacts: [],
      usage: { wallMs, modelRequests: 0, remoteRequests: 1, feeInr: 0, tokensIn: null, tokensOut: null },
      leftDevice: [`One voice recording (${audio.byteLength} bytes) to ${host}`],
      limitations: ["free_remote_quota: the fee is ₹0 only while the operator's free Workers AI quota lasts."],
    };
    if (/^[0-9a-f-]{36}$/.test(projectId)) {
      try {
        await store.mutate(projectId, (p) => {
          p.ledger.receipts = [...p.ledger.receipts, receipt].slice(-50);
          for (const d of receipt.leftDevice) if (!p.ledger.leftDevice.includes(d)) p.ledger.leftDevice.push(d);
          return p;
        });
      } catch {
        /* the recording may arrive before a project exists */
      }
    }
    bus.emit({ requestId: runId, runId, projectId, phase: "voice", outcome: outcome === "ok" ? "ok" : "failed", message: error ?? "Transcript ready", quantities: { wallMs, chars: text.length } });
    if (error) return reply.code(502).send({ error: `${error}. You can keep typing.`, receipt });
    return { text, language, receipt };
  });
}

