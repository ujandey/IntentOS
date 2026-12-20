export const OLLAMA_BASE = "http://127.0.0.1:11434";

export function ollamaBase(env: string | undefined): string {
  if (!env) return OLLAMA_BASE;
  const m = /^http:\/\/127\.0\.0\.1:(\d{2,5})$/.exec(env.trim());
  if (!m || Number(m[1]) > 65535) throw new Error("INTENTOS_OLLAMA_URL must be http://127.0.0.1:<port>; IntentOS only talks to a local Ollama");
  return env.trim();
}
export const PREFERRED_MODELS = ["qwen3.5:4b", "qwen3.5:2b"] as const;

export interface OllamaModelInfo {
  name: string;
  digest: string | null;
  sizeBytes: number | null;
}

export interface OllamaStatus {
  reachable: boolean;
  version: string | null;
  models: OllamaModelInfo[];
  chosen: string | null;
  alternatives: string[];
  digest: string | null;
  capabilities: string[];
  contextLength: number | null;
  error: string | null;
  checkedAt: string;
}

export interface ChatMetrics {
  done_reason: string | null;
  prompt_eval_count: number | null;
  eval_count: number | null;
  load_duration: number | null;
  total_duration: number | null;
  prompt_eval_duration: number | null;
  eval_duration: number | null;
}

export interface ChatResult extends ChatMetrics {
  content: string;
  model: string;
  wallMs: number;
}

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export interface ChatClient {
  chat(req: { model: string; messages: ChatMessage[]; format: object; signal: AbortSignal; numPredict?: number }): Promise<ChatResult>;
}

type Fetch = typeof fetch;

async function getJson(f: Fetch, url: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
  const res = await f(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function probeOllama(f: Fetch = fetch, base = OLLAMA_BASE): Promise<OllamaStatus> {
  const checkedAt = new Date().toISOString();
  const empty: OllamaStatus = { reachable: false, version: null, models: [], chosen: null, alternatives: [], digest: null, capabilities: [], contextLength: null, error: null, checkedAt };
  try {
    const tags = (await getJson(f, `${base}/api/tags`, {}, 1500)) as { models?: { name?: string; model?: string; digest?: string; size?: number }[] };
    const models: OllamaModelInfo[] = (tags.models ?? []).map((m) => ({ name: String(m.name ?? m.model ?? ""), digest: m.digest ?? null, sizeBytes: num(m.size) })).filter((m) => m.name);
    let version: string | null = null;
    try {
      version = String(((await getJson(f, `${base}/api/version`, {}, 1000)) as { version?: string }).version ?? "") || null;
    } catch {
      version = null;
    }
    const names = models.map((m) => m.name);
    const installed = PREFERRED_MODELS.filter((p) => names.includes(p));
    const chosen = installed[0] ?? null;
    const status: OllamaStatus = { ...empty, reachable: true, version, models, chosen, alternatives: installed.slice(1), digest: models.find((m) => m.name === chosen)?.digest ?? null };
    if (chosen) {
      try {
        const show = (await getJson(f, `${base}/api/show`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: chosen }) }, 2500)) as {
          capabilities?: string[];
          model_info?: Record<string, unknown>;
        };
        status.capabilities = Array.isArray(show.capabilities) ? show.capabilities.map(String) : [];
        const ctxKey = Object.keys(show.model_info ?? {}).find((k) => k.endsWith(".context_length"));
        status.contextLength = ctxKey ? num(show.model_info![ctxKey]) : null;
      } catch (e) {
        status.error = `show failed: ${(e as Error).message}`;
      }
    }
    return status;
  } catch (e) {
    return { ...empty, error: (e as Error).name === "TimeoutError" ? "Ollama did not answer within 1.5 s" : `Ollama is not running on ${base.replace("http://", "")}` };
  }
}

export function createOllamaClient(opts: { fetch?: Fetch; base?: string; onRequest?: () => void } = {}): ChatClient {
  const f = opts.fetch ?? fetch;
  const base = opts.base ?? OLLAMA_BASE;
  return {
    async chat({ model, messages, format, signal, numPredict }) {
      const started = performance.now();
      opts.onRequest?.();
      const res = await f(`${base}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal,
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          think: false,
          format,
          options: { temperature: 0, num_ctx: 4096, num_predict: numPredict ?? 768 },
        }),
      });
      if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}`);
      const body = (await res.json()) as Record<string, unknown> & { message?: { content?: string } };
      return {
        content: String(body.message?.content ?? ""),
        model: String(body.model ?? model),
        wallMs: Math.round(performance.now() - started),
        done_reason: typeof body.done_reason === "string" ? body.done_reason : null,
        prompt_eval_count: num(body.prompt_eval_count),
        eval_count: num(body.eval_count),
        load_duration: num(body.load_duration),
        total_duration: num(body.total_duration),
        prompt_eval_duration: num(body.prompt_eval_duration),
        eval_duration: num(body.eval_duration),
      };
    },
  };
}

