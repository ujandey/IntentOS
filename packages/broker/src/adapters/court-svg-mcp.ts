import * as z from "zod";
import type { Adapter } from "@intentos/contracts";
import { LocalMcpClient, McpDeniedError } from "../mcp/client";
import { ALLOWED_TOOLS } from "../mcp/tools";
import { paletteFrom } from "../palette";
import { svgProblems } from "../svg";
import { sha256Hex } from "../digest";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, num, storeOutput, str, unavailable } from "./common";
import { courtOptions } from "./court-options";

export const CourtSvgResult = z.object({ svg: z.string().max(256 * 1024), bytes: z.number().int().nonnegative(), sha256: z.string() });

export interface CourtSvgMcpOptions {
  testFaults?: boolean;
  allowedTools?: readonly string[];
}

export function courtSvgMcpAdapter(ctx: AdapterContext, opts: CourtSvgMcpOptions = {}): RegisteredAdapter & { client: () => Promise<LocalMcpClient> } {
  const m = manifest({
    id: "court-svg.mcp",
    provider: "IntentOS local MCP server (stdio)",
    version: "0.1.0",
    operations: ["image.court_svg"],
    inputTypes: [],
    outputTypes: ["image/svg+xml"],
    transport: "mcp_stdio",
    license: "original",
    timeoutMs: 8_000,
    fallbackIds: ["court-svg.library"],
  });
  let client: LocalMcpClient | null = null;
  const getClient = async () => {
    if (!client) {
      client = new LocalMcpClient({ homeDir: await ctx.store.owned("mcp-home"), allowedTools: opts.allowedTools ?? ALLOWED_TOOLS, testFaults: opts.testFaults ?? false });
    }
    return client;
  };
  const adapter: Adapter = {
    manifest: m,
    async probe(signal) {
      try {
        const c = await getClient();
        await c.connect(signal);
        const tools = c.discoveredTools();
        if (!tools.includes("generate_court_svg")) return unavailable("server did not advertise generate_court_svg");
        return available(`stdio server ${c.serverInfo?.name ?? "?"} ${c.serverInfo?.version ?? ""} advertises ${tools.join(", ")}`);
      } catch (err) {
        return unavailable(`could not start the local MCP server: ${(err as Error).message}`, "The library route produces the same court.");
      }
    },
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      const c = await getClient();
      try {
        const tool = str(req, "mcpTool", "generate_court_svg");
        const { value, record } = await c.call(tool, { palette: paletteFrom(req), ...courtOptions(req) }, CourtSvgResult, { timeoutMs: num(req, "mcpTimeoutMs", m.timeoutMs - 500), signal });
        if (sha256Hex(value.svg) !== value.sha256) return failure("server-reported hash does not match the SVG bytes", performance.now() - t0);
        const art = await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(value.svg), "image/svg+xml");
        return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations: [`MCP ${record.tool} took ${record.durationMs} ms, result sha256 ${record.resultSha256.slice(0, 12)}.`] };
      } catch (err) {
        if (signal.aborted) throw err;
        return failure(`MCP call failed: ${(err as Error).message}`, performance.now() - t0, !(err instanceof McpDeniedError));
      }
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) problems.push(...svgProblems(new TextDecoder().decode((await ctx.store.bytes(a.id)) ?? new Uint8Array())));
      return { ok: problems.length === 0, problems };
    },
    async cancel() {
      client?.cancelAll();
    },
    async dispose() {
      await client?.close();
      client = null;
    },
  };
  return { adapter, lane: "tool", client: getClient };
}

