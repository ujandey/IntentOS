import { afterEach, describe, expect, it } from "vitest";
import { LocalMcpClient, McpDeniedError, McpResultError, processAlive } from "../src/mcp/client";
import { ALLOWED_TOOLS } from "../src/mcp/tools";
import { CourtSvgResult } from "../src/adapters/court-svg-mcp";
import { svgProblems } from "../src/svg";
import { sha256Hex } from "../src/digest";
import * as z from "zod";
import { tempDir } from "./helpers";

const palette = { bg: "#0d1117", surface: "#161b22", ink: "#f2f4f3", muted: "#9aa4ad", accent: "#f5c518", accentInk: "#0d1117" };
const clients: LocalMcpClient[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()));
});

async function start(faults: boolean, extraAllowed: string[] = []) {
  const { dir } = await tempDir("mcp");
  const c = new LocalMcpClient({ homeDir: `${dir}/home`, allowedTools: [...ALLOWED_TOOLS, ...extraAllowed], testFaults: faults });
  clients.push(c);
  await c.connect();
  return c;
}

describe("real MCP stdio round trip", () => {
  it("starts, discovers the three tools and returns validated SVG bytes", async () => {
    const c = await start(false);
    expect(c.serverInfo).toEqual({ name: "intentos-local-assets", version: "0.1.0" });
    expect(c.discoveredTools()).toEqual(["assets_search", "audit_design_tokens", "generate_court_svg"]);
    expect(c.pid).toBeGreaterThan(0);
    const { value, record } = await c.call("generate_court_svg", { palette, width: 640 }, CourtSvgResult, { timeoutMs: 5000 });
    expect(value.svg.startsWith("<svg")).toBe(true);
    expect(svgProblems(value.svg)).toEqual([]);
    expect(sha256Hex(value.svg)).toBe(value.sha256);
    expect(record.durationMs).toBeGreaterThanOrEqual(0);
    expect(record.resultSha256).toMatch(/^[0-9a-f]{64}$/);
    const search = await c.call("assets_search", { query: "shuttle sound" }, z.object({ results: z.array(z.object({ id: z.string() })) }), { timeoutMs: 5000 });
    expect(search.value.results.map((r) => r.id)).toContain("sfx-shuttle-hit");
    const audit = await c.call("audit_design_tokens", { palette }, z.object({ ok: z.boolean() }), { timeoutMs: 5000 });
    expect(audit.value.ok).toBe(true);
  });

  it("turns an invalid palette into a tool error and honours renderer options", async () => {
    const c = await start(false);
    await expect(c.call("generate_court_svg", { palette: { ...palette, accent: "purple" } }, CourtSvgResult, { timeoutMs: 5000 })).rejects.toThrow();
    const portrait = await c.call("generate_court_svg", { palette, orientation: "portrait", title: "Court 2" }, CourtSvgResult, { timeoutMs: 5000 });
    expect(portrait.value.svg).toContain("Court 2");
    expect(svgProblems(portrait.value.svg)).toEqual([]);
  });

  it("denies tools that are not allowlisted or not advertised", async () => {
    const c = await start(true);
    expect(c.discoveredTools()).toContain("fault_env");
    await expect(c.call("fault_env", {}, z.any(), { timeoutMs: 2000 })).rejects.toBeInstanceOf(McpDeniedError);
    const c2 = await start(false, ["delete_everything"]);
    await expect(c2.call("delete_everything", {}, z.any(), { timeoutMs: 2000 })).rejects.toThrow(/not advertised/);
  });

  it("rejects invalid output and unsafe SVG", async () => {
    const c = await start(true, ["fault_env", "fault_bad_svg"]);
    await expect(c.call("fault_env", {}, CourtSvgResult, { timeoutMs: 3000 })).rejects.toBeInstanceOf(McpResultError);
    const bad = await c.call("fault_bad_svg", {}, CourtSvgResult, { timeoutMs: 3000 });
    expect(svgProblems(bad.value.svg)).toContain("contains executable or embedded content");
  });

  it("passes a sanitized environment with no secrets", async () => {
    process.env.STITCH_API_KEY = "test-secret-not-real";
    try {
      const c = await start(true, ["fault_env"]);
      const { value } = await c.call("fault_env", {}, z.object({ keys: z.array(z.string()) }), { timeoutMs: 3000 });
      expect(value.keys).not.toContain("STITCH_API_KEY");
      expect(value.keys.filter((k) => !k.startsWith("__CF_")).sort()).toEqual(["HOME", "INTENTOS_MCP_FAULTS", "LOGNAME", "NODE_NO_WARNINGS", "PATH", "SHELL", "TERM", "USER"]);
    } finally {
      delete process.env.STITCH_API_KEY;
    }
  });

  it("enforces timeouts and cancellation, then the server keeps serving", async () => {
    const c = await start(true, ["fault_slow"]);
    const t0 = performance.now();
    await expect(c.call("fault_slow", { ms: 20_000 }, z.any(), { timeoutMs: 300 })).rejects.toThrow();
    expect(performance.now() - t0).toBeLessThan(3000);
    const ac = new AbortController();
    const p = c.call("fault_slow", { ms: 20_000 }, z.any(), { timeoutMs: 10_000, signal: ac.signal });
    setTimeout(() => ac.abort(new Error("user cancelled")), 100);
    await expect(p).rejects.toThrow();
    const ok = await c.call("generate_court_svg", { palette }, CourtSvgResult, { timeoutMs: 5000 });
    expect(ok.value.bytes).toBeGreaterThan(500);
  });

  it("closes the child process with no zombie left", async () => {
    const c = await start(false);
    const pid = c.pid!;
    expect(processAlive(pid)).toBe(true);
    await c.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(processAlive(pid)).toBe(false);
  });
});

