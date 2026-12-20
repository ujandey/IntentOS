import { renderSiteHTML } from "@intentos/renderer";
import { HOST_MESSAGE, RUNTIME_MESSAGE, type Goal, type HostCommand, type RuntimeMessage, type SiteSpec } from "@intentos/contracts";
import type { ServerMessage } from "../shared/api.ts";

type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export function randomId(bytes = 12): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public liveRev?: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let res: Response;
  try {
    res = await fetch(path, { method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"), headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, credentials: "omit", cache: "no-store" });
  } catch {
    throw new ApiError(0, "network", "No connection. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; code?: string; liveRev?: number }) | null;
  if (!res.ok) throw new ApiError(res.status, data?.code ?? "error", data?.error ?? "Something went wrong.", data?.liveRev);
  return data as T;
}

export type LiveStatus = "live" | "polling" | "offline";

export function connectLive(opts: {
  roomId: string;
  token: string;
  onMessage: (m: ServerMessage) => void;
  poll: () => Promise<void>;
  onStatus: (s: LiveStatus) => void;
  onClosed: (reason: string) => void;
}): { resync: () => void; stop: () => void } {
  let ws: WebSocket | null = null;
  let stopped = false;
  let failures = 0;
  let pollTimer = 0;
  let pingTimer = 0;
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const startPolling = () => {
    opts.onStatus("polling");
    const delay = Math.min(15_000, 2_000 * 2 ** Math.min(failures, 3));
    window.clearTimeout(pollTimer);
    pollTimer = window.setTimeout(async () => {
      try {
        await opts.poll();
      } catch {}
      if (!stopped) open();
    }, delay);
  };
  const open = () => {
    if (stopped) return;
    try {
      ws = new WebSocket(`${proto}//${location.host}/ws/${opts.roomId}`, ["intentos.v1", `t.${opts.token}`]);
    } catch {
      failures++;
      startPolling();
      return;
    }
    ws.addEventListener("open", () => {
      failures = 0;
      opts.onStatus("live");
      window.clearInterval(pingTimer);
      pingTimer = window.setInterval(() => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: "ping" })), 25_000);
    });
    ws.addEventListener("message", (e) => {
      try {
        const m = JSON.parse(String(e.data)) as ServerMessage;
        if (m.type === "closed") {
          stopped = true;
          opts.onClosed(m.reason);
        } else opts.onMessage(m);
      } catch {}
    });
    ws.addEventListener("close", (e) => {
      window.clearInterval(pingTimer);
      if (stopped) return;
      if (e.code === 4000 || e.code === 4001) {
        stopped = true;
        opts.onClosed(e.code === 4001 ? "You left this room." : "This room has closed.");
        return;
      }
      failures++;
      startPolling();
    });
  };
  open();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !stopped && ws?.readyState !== WebSocket.OPEN) {
      window.clearTimeout(pollTimer);
      open();
    }
  });
  return {
    resync: () => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "resync" }));
      else void opts.poll().catch(() => {});
    },
    stop: () => {
      stopped = true;
      window.clearTimeout(pollTimer);
      window.clearInterval(pingTimer);
      ws?.close(1000);
    },
  };
}

export interface Frame {
  iframe: HTMLIFrameElement;
  nonce: string;
  send: (command: HostCommand) => void;
  destroy: () => void;
}

export function mountSite(container: HTMLElement, spec: SiteSpec, goal: Goal | null, onMessage: (m: RuntimeMessage) => void, title: string): Frame {
  const nonce = randomId(16);
  const iframe = h("iframe", { sandbox: "allow-scripts", title, class: "site-frame", referrerpolicy: "no-referrer" });
  iframe.srcdoc = renderSiteHTML(spec, { mode: "playtest", nonce, goal, assets: { courtSvg: null } });
  const listener = (e: MessageEvent) => {
    if (e.source !== iframe.contentWindow) return;
    const d = e.data as RuntimeMessage | null;
    if (!d || typeof d !== "object" || d.source !== RUNTIME_MESSAGE || d.nonce !== nonce) return;
    onMessage(d);
  };
  window.addEventListener("message", listener);
  container.replaceChildren(iframe);
  return {
    iframe,
    nonce,
    send: (command) => iframe.contentWindow?.postMessage({ source: HOST_MESSAGE, nonce, command }, "*"),
    destroy: () => window.removeEventListener("message", listener),
  };
}

export function formatMs(ms: number | null): string {
  if (ms === null) return "none yet";
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

export function countdown(expiresAt: number): string {
  const left = Math.max(0, expiresAt - Date.now());
  const m = Math.floor(left / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function fill(el: Element, ...children: (Node | string | null | undefined | false)[]): void {
  el.replaceChildren(...(children.filter((c) => c !== null && c !== undefined && c !== false) as (Node | string)[]));
}
