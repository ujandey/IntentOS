import path from "node:path";
import { mkdir } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import * as z from "zod";
import { sha256Hex, canonicalJson } from "../digest";

export const SERVER_ENTRY = path.resolve(import.meta.dirname, "entry.mjs");
const MAX_RESULT_BYTES = 512 * 1024;

export class McpDeniedError extends Error {}
export class McpResultError extends Error {}

export interface McpCallRecord {
  tool: string;
  durationMs: number;
  resultSha256: string;
  resultBytes: number;
}

export interface LocalMcpOptions {
  homeDir: string;
  allowedTools: readonly string[];
  connectTimeoutMs?: number;
  testFaults?: boolean;
}

export class LocalMcpClient {
  private client: Client | null = null;
  private transport: StdioClientTransport | null = null;
  private tools = new Map<string, { name: string }>();
  private inflight = new Set<AbortController>();
  readonly calls: McpCallRecord[] = [];
  serverInfo: { name: string; version: string } | null = null;
  stderrTail = "";

  private readonly opts: LocalMcpOptions;
  constructor(opts: LocalMcpOptions) {
    this.opts = opts;
  }

  get pid(): number | null {
    return this.transport?.pid ?? null;
  }

  get connected(): boolean {
    return this.client !== null;
  }

  discoveredTools(): string[] {
    return [...this.tools.keys()].sort();
  }

  async connect(signal?: AbortSignal): Promise<void> {
    if (this.client) return;
    await mkdir(this.opts.homeDir, { recursive: true });
    const env: Record<string, string> = {
      HOME: this.opts.homeDir,
      PATH: "/usr/bin:/bin",
      SHELL: "",
      TERM: "dumb",
      USER: "intentos",
      LOGNAME: "intentos",
      NODE_NO_WARNINGS: "1",
    };
    if (this.opts.testFaults) env.INTENTOS_MCP_FAULTS = "1";
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["--disable-warning=ExperimentalWarning", SERVER_ENTRY],
      env,
      stderr: "pipe",
      cwd: path.dirname(SERVER_ENTRY),
    });
    transport.stderr?.on("data", (chunk: Buffer) => {
      this.stderrTail = (this.stderrTail + chunk.toString("utf8")).slice(-4000);
    });
    const client = new Client({ name: "intentos-broker", version: "0.1.0" });
    this.transport = transport;
    const timeout = AbortSignal.timeout(this.opts.connectTimeoutMs ?? 10_000);
    const connectSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      await raceAbort(client.connect(transport), connectSignal);
      const listed = await client.listTools(undefined, { signal: connectSignal });
      this.tools = new Map(listed.tools.map((t) => [t.name, { name: t.name }]));
      const v = client.getServerVersion();
      this.serverInfo = v ? { name: v.name, version: v.version } : null;
      this.client = client;
    } catch (err) {
      this.client = client;
      await this.close();
      throw err;
    }
  }

  async call<T>(tool: string, args: Record<string, unknown>, schema: z.ZodType<T>, opts: { timeoutMs: number; signal?: AbortSignal }): Promise<{ value: T; record: McpCallRecord }> {
    if (!this.opts.allowedTools.includes(tool)) throw new McpDeniedError(`tool "${tool}" is not on the allowlist`);
    if (!this.client) await this.connect(opts.signal);
    if (!this.tools.has(tool)) throw new McpDeniedError(`tool "${tool}" was not advertised by the server`);
    const local = new AbortController();
    this.inflight.add(local);
    const signal = AbortSignal.any([local.signal, AbortSignal.timeout(opts.timeoutMs), ...(opts.signal ? [opts.signal] : [])]);
    const t0 = performance.now();
    try {
      const result = await this.client!.callTool({ name: tool, arguments: args }, { signal, timeout: opts.timeoutMs });
      const durationMs = Math.round(performance.now() - t0);
      if (result.isError) throw new McpResultError(`tool ${tool} reported an error`);
      const encoded = canonicalJson(result.structuredContent ?? null);
      const resultBytes = Buffer.byteLength(encoded, "utf8");
      if (resultBytes > MAX_RESULT_BYTES) throw new McpResultError(`tool ${tool} returned ${resultBytes} bytes, over the cap`);
      const parsed = schema.safeParse(result.structuredContent);
      if (!parsed.success) throw new McpResultError(`tool ${tool} returned an invalid result: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      const record = { tool, durationMs, resultSha256: sha256Hex(encoded), resultBytes };
      this.calls.push(record);
      return { value: parsed.data, record };
    } finally {
      this.inflight.delete(local);
    }
  }

  cancelAll(): void {
    for (const c of this.inflight) c.abort(new Error("cancelled"));
  }

  async close(): Promise<void> {
    this.cancelAll();
    const client = this.client;
    const transport = this.transport;
    const pid = transport?.pid ?? null;
    this.client = null;
    this.transport = null;
    this.tools.clear();
    await client?.close().catch(() => undefined);
    await transport?.close().catch(() => undefined);
    if (pid !== null && processAlive(pid)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }
}

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function raceAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason instanceof Error ? signal.reason : new Error("aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

