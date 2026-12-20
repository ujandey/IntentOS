import { sha256Hex } from "./digest";

export const TOKEN_ESTIMATE_LABEL = "estimate: UTF-8 bytes / 4, not a provider count";

export function estimateTokens(text: string): number {
  return Math.ceil(new TextEncoder().encode(text).byteLength / 4);
}

export interface Section {
  id: string;
  text: string;
}

export interface Observation {
  id: string;
  kind: "error" | "success" | "log";
  text: string;
  at: number;
}

export interface BuiltContext {
  text: string;
  order: string[];
  inspector: ContextInspector;
}

export interface ContextInspector {
  loaded: string[];
  available: string[];
  rawBytes: number;
  suppliedBytes: number;
  estimatedTokens: { value: number; label: string };
  budgetTokens: number;
  overBudget: boolean;
  handles: { handle: string; bytes: number }[];
  retrievalExample: { handle: string; firstLine: string; bytes: number } | null;
}

export class ObservationStore {
  private blobs = new Map<string, string>();

  put(text: string): string {
    const handle = `obs:sha256:${sha256Hex(text).slice(0, 16)}`;
    this.blobs.set(handle, text);
    return handle;
  }

  get(handle: string): string | null {
    return this.blobs.get(handle) ?? null;
  }

  handles(): string[] {
    return [...this.blobs.keys()];
  }
}

const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const PROGRESS = /^\s*(?:[\[(]?[#=>.\- ]{6,}[\])]?\s*)?\d{1,3}%\s*(?:\||$)|^\s*[⠁-⣿]\s/;

export function filterLog(text: string): string {
  const out: string[] = [];
  let prev = "";
  let repeats = 0;
  for (const raw of text.replace(ANSI, "").replace(/\r(?!\n)/g, "\n").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (PROGRESS.test(line)) continue;
    if (line === prev) {
      repeats++;
      continue;
    }
    if (repeats > 0) out.push(`  (previous line repeated ${repeats} more time${repeats > 1 ? "s" : ""})`);
    repeats = 0;
    out.push(line);
    prev = line;
  }
  if (repeats > 0) out.push(`  (previous line repeated ${repeats} more time${repeats > 1 ? "s" : ""})`);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const PRESERVE: RegExp[] = [
  /AssertionError|expected .+ (?:to|but)|\bFAIL(?:ED)?\b|✗|×|\bassert/i,
  /^\s*(?:at |Error:|TypeError|RangeError|SyntaxError)/,
  /(?:^|[\s"'`(])(?:\.{0,2}\/)?[\w@.-]+(?:\/[\w@.-]+)+\.\w{1,6}(?::\d+(?::\d+)?)?/,
  /\b\d+(?:\.\d+)?\s?(?:px|rem|em|ms|s|KB|MB|GB|%|₹|INR|fps|Hz|kHz|dB)\b|₹\s?\d/,
  /["“][^"”]{2,}["”]/,
  /\block(?:ed)?\b|\bmust\b|\bnever\b|\bno\s+\w+/i,
  /^\s*[{[]|"\$?schema"|\btype\s*:\s*["']?\w+/,
];

export function preservedLines(text: string): string[] {
  const lines = text.split("\n");
  const keep: string[] = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      keep.push(line);
      continue;
    }
    if (inFence || PRESERVE.some((re) => re.test(line))) keep.push(line);
  }
  return keep;
}

export interface BuildOptions {
  stable: Section[];
  observations: Observation[];
  userDelta: string;
  budgetTokens: number;
  longObservationBytes?: number;
  keepErrors?: number;
  store?: ObservationStore;
}

export function buildContext(opts: BuildOptions): BuiltContext & { store: ObservationStore } {
  const store = opts.store ?? new ObservationStore();
  const longBytes = opts.longObservationBytes ?? 2048;
  const keepErrors = opts.keepErrors ?? 2;
  const enc = new TextEncoder();
  const rawBytes = [...opts.stable.map((s) => s.text), ...opts.observations.map((o) => o.text), opts.userDelta].reduce((n, t) => n + enc.encode(t).byteLength, 0);
  const handles: { handle: string; bytes: number }[] = [];
  const parts: string[] = [];
  const order: string[] = [];

  for (const s of opts.stable) {
    parts.push(`## ${s.id}\n${s.text}`);
    order.push(`stable:${s.id}`);
  }

  const sorted = [...opts.observations].sort((a, b) => a.at - b.at);
  const errors = sorted.filter((o) => o.kind === "error");
  const latestErrors = new Set(errors.slice(-keepErrors).map((o) => o.id));
  const successes = sorted.filter((o) => o.kind === "success");
  const latestSuccess = successes.at(-1)?.id;
  const compacted: string[] = [];
  const obsParts: string[] = [];
  for (const o of sorted) {
    const filtered = o.kind === "log" ? filterLog(o.text) : o.text;
    const bytes = enc.encode(filtered).byteLength;
    if (o.kind === "success" && o.id !== latestSuccess) {
      const h = store.put(o.text);
      handles.push({ handle: h, bytes: enc.encode(o.text).byteLength });
      compacted.push(h);
      continue;
    }
    if (o.kind === "error" && !latestErrors.has(o.id)) {
      const h = store.put(o.text);
      handles.push({ handle: h, bytes: enc.encode(o.text).byteLength });
      const keep = preservedLines(o.text);
      obsParts.push(`### ${o.id} (older error, full text at ${h})\n${keep.join("\n")}`);
      order.push(`obs:${o.id}`);
      continue;
    }
    if (bytes > longBytes) {
      const h = store.put(o.text);
      handles.push({ handle: h, bytes: enc.encode(o.text).byteLength });
      const keep = preservedLines(filtered);
      const kept = keep.join("\n");
      if (enc.encode(kept).byteLength >= bytes * 0.9) obsParts.push(`### ${o.id} (${o.kind}, ${bytes} bytes stored at ${h}; kept whole because key-line masking would not shrink it)\n${filtered}`);
      else obsParts.push(`### ${o.id} (${o.kind}, ${bytes} bytes stored at ${h}; kept ${keep.length} key lines)\n${kept}`);
    } else {
      obsParts.push(`### ${o.id} (${o.kind})\n${filtered}`);
    }
    order.push(`obs:${o.id}`);
  }
  if (compacted.length) {
    parts.push(`## earlier successes\n${compacted.length} earlier successful output${compacted.length > 1 ? "s" : ""} compacted; retrieve with ${compacted.join(", ")}`);
    order.push("compacted-successes");
  }
  parts.push(...obsParts);
  parts.push(`## user change\n${opts.userDelta}`);
  order.push("user-delta");
  const text = parts.join("\n\n");
  const suppliedBytes = enc.encode(text).byteLength;
  const est = estimateTokens(text);
  const example = handles[0] ? { handle: handles[0].handle, firstLine: (store.get(handles[0].handle) ?? "").split("\n")[0]!.slice(0, 120), bytes: handles[0].bytes } : null;
  return {
    text,
    order,
    store,
    inspector: {
      loaded: order,
      available: [...opts.stable.map((s) => `stable:${s.id}`), ...sorted.map((o) => `obs:${o.id}`), "user-delta"],
      rawBytes,
      suppliedBytes,
      estimatedTokens: { value: est, label: TOKEN_ESTIMATE_LABEL },
      budgetTokens: opts.budgetTokens,
      overBudget: est > opts.budgetTokens,
      handles,
      retrievalExample: example,
    },
  };
}

