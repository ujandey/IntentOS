import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStudioApp, type AppOptions } from "../src/server/app";
import { createBroker } from "../src/server/deps";
import type { ChatClient, ChatResult, OllamaStatus } from "../src/intent/ollama";
import type { Project } from "../src/shared/project";

export const PORT = 5310;
export const HOST = `127.0.0.1:${PORT}`;
export const ORIGIN = `http://${HOST}`;

export const NO_OLLAMA: OllamaStatus = { reachable: false, version: null, models: [], chosen: null, alternatives: [], digest: null, capabilities: [], contextLength: null, error: "not running", checkedAt: "" };
export const FAKE_QWEN: OllamaStatus = { ...NO_OLLAMA, reachable: true, version: "test", models: [{ name: "qwen3.5:4b", digest: "fake", sizeBytes: 1 }], chosen: "qwen3.5:4b", error: null };

export function scripted(replies: (string | Error | "hang")[], counter = { n: 0 }): ChatClient & { counter: { n: number } } {
  let i = 0;
  return {
    counter,
    async chat({ signal }): Promise<ChatResult> {
      counter.n++;
      const r = replies[Math.min(i++, replies.length - 1)]!;
      if (r === "hang")
        return new Promise((_, rej) => signal.addEventListener("abort", () => rej(signal.reason ?? new Error("aborted")), { once: true }));
      if (r instanceof Error) throw r;
      return { content: r, model: "qwen3.5:4b", wallMs: 1, done_reason: r.endsWith("}") ? "stop" : "length", prompt_eval_count: 100, eval_count: 50, load_duration: 1, total_duration: 2, prompt_eval_duration: 1, eval_duration: 1 };
    },
  };
}

export async function makeApp(extra: Partial<AppOptions> = {}, dataDir?: string) {
  const dir = dataDir ?? (await mkdtemp(join(tmpdir(), "intentos-studio-")));
  const s = await createStudioApp({ dataDir: dir, port: PORT, broker: await createBroker({ dataDir: join(dir, "broker"), allowRemote: false, budgetInr: 0 }), probe: async () => NO_OLLAMA, token: "test-token-123", ...extra });
  const cookie = `intentos_session=${s.token}`;
  const call = async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: unknown, headers: Record<string, string> = {}) => {
    const res = await s.app.inject({ method, url, payload: payload as never, headers: { host: HOST, origin: ORIGIN, cookie, ...(payload !== undefined ? { "content-type": "application/json" } : {}), ...headers } });
    return { status: res.statusCode, json: () => res.json(), res };
  };
  return { ...s, dir, call };
}

export async function waitFor(get: () => Promise<Project>, pred: (p: Project) => boolean, ms = 5000): Promise<Project> {
  const t0 = Date.now();
  for (;;) {
    const p = await get();
    if (pred(p)) return p;
    if (Date.now() - t0 > ms) throw new Error(`timed out; state ${p.state}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

