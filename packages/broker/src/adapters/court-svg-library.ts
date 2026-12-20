import type { Adapter } from "@intentos/contracts";
import { courtSvg } from "../court";
import { paletteFrom } from "../palette";
import { svgProblems } from "../svg";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, noopCancel, storeOutput } from "./common";
import { courtOptions } from "./court-options";

export function courtSvgLibraryAdapter(ctx: AdapterContext): RegisteredAdapter {
  const m = manifest({
    id: "court-svg.library",
    provider: "IntentOS renderer courtSvg",
    version: "0.1.0",
    operations: ["image.court_svg"],
    inputTypes: [],
    outputTypes: ["image/svg+xml"],
    transport: "library",
    license: "original",
    timeoutMs: 2_000,
    fallbackIds: ["court-svg.mcp"],
  });
  const adapter: Adapter = {
    manifest: m,
    probe: async () => available("procedural generator is part of this package"),
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      signal.throwIfAborted();
      let svg: string;
      try {
        svg = courtSvg(paletteFrom(req), courtOptions(req));
      } catch (err) {
        return failure(`invalid palette: ${(err as Error).message}`, performance.now() - t0, false);
      }
      const art = await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(svg), "image/svg+xml");
      return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations: [] };
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) {
        const bytes = await ctx.store.bytes(a.id);
        if (!bytes) problems.push(`missing ${a.id}`);
        else problems.push(...svgProblems(new TextDecoder().decode(bytes)));
      }
      return { ok: problems.length === 0, problems };
    },
    cancel: noopCancel,
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}

