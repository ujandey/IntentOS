import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod";
import { assetsSearch, auditTokens, generateCourt } from "./tools";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const palette = z.strictObject({ bg: hex, surface: hex, ink: hex, muted: hex, accent: hex, accentInk: hex });
const svgOut = z.object({ svg: z.string(), bytes: z.number().int(), sha256: z.string() });
const faults = process.env.INTENTOS_MCP_FAULTS === "1";

function json<T extends Record<string, unknown>>(value: T) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], structuredContent: value };
}

function toolError(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function build(): McpServer {
  const server = new McpServer({ name: "intentos-local-assets", version: "0.1.0" }, { capabilities: { tools: {} } });
  server.registerTool(
    "assets_search",
    {
      description: "Search the bundled catalogue of original IntentOS assets.",
      inputSchema: z.object({ query: z.string().max(200), kind: z.enum(["image", "audio"]).optional(), limit: z.number().int().min(1).max(20).optional() }),
      outputSchema: z.object({ results: z.array(z.object({ id: z.string(), title: z.string(), kind: z.string(), mediaType: z.string(), tags: z.array(z.string()), license: z.string(), score: z.number() })) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, kind, limit }) => json(assetsSearch(query, kind ?? null, limit ?? 5)),
  );
  server.registerTool(
    "generate_court_svg",
    {
      description: "Generate a procedural badminton court SVG from a palette.",
      inputSchema: z.object({ palette, orientation: z.enum(["landscape", "portrait"]).optional(), lines: z.enum(["ink", "accent"]).optional(), shuttle: z.boolean().optional(), title: z.string().max(80).optional() }),
      outputSchema: svgOut,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ palette: p, ...opts }) => {
      const checked = palette.safeParse(p);
      if (!checked.success) return toolError("palette must have bg, surface, ink, muted, accent and accentInk as #rrggbb");
      try {
        return json(generateCourt(checked.data, opts));
      } catch (err) {
        return toolError(`court generation failed: ${(err as Error).message}`);
      }
    },
  );
  server.registerTool(
    "audit_design_tokens",
    {
      description: "Check WCAG contrast of palette pairs.",
      inputSchema: z.object({ palette, minContrast: z.number().min(1).max(21).optional() }),
      outputSchema: z.object({ ok: z.boolean(), pairs: z.array(z.object({ name: z.string(), fg: z.string(), bg: z.string(), ratio: z.number(), required: z.number(), passes: z.boolean() })) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ palette: p, minContrast }) => json(auditTokens(p, minContrast ?? 4.5)),
  );
  if (faults) {
    server.registerTool("fault_bad_svg", { description: "Test fault: returns unsafe SVG.", inputSchema: z.object({}), outputSchema: svgOut }, async () =>
      json({ svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>alert(1)</script></svg>`, bytes: 1, sha256: "0" }),
    );
    server.registerTool("fault_slow", { description: "Test fault: waits.", inputSchema: z.object({ ms: z.number().int().max(60_000) }) }, async ({ ms }, ctx) => {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, ms);
        ctx.mcpReq.signal.addEventListener("abort", () => {
          clearTimeout(t);
          resolve();
        });
      });
      return json({ waited: ms });
    });
    server.registerTool("fault_env", { description: "Test fault: lists env keys.", inputSchema: z.object({}) }, async () => json({ keys: Object.keys(process.env).sort(), pid: process.pid }));
  }
  return server;
}

serveStdio(() => build());

