import type { Adapter } from "@intentos/contracts";
import { catalogueEntry, searchAssets } from "../assets/catalogue";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, noopCancel, num, storeOutput, str } from "./common";

export function assetsSearchAdapter(ctx: AdapterContext): RegisteredAdapter {
  const m = manifest({
    id: "assets-search.local",
    provider: "IntentOS asset catalogue",
    version: "0.1.0",
    operations: ["assets.search"],
    inputTypes: [],
    outputTypes: ["application/json"],
    transport: "library",
    license: "original",
    timeoutMs: 2_000,
  });
  const adapter: Adapter = {
    manifest: m,
    probe: async () => available("catalogue of original generated assets"),
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      signal.throwIfAborted();
      const kind = str(req, "kind", "");
      if (kind && kind !== "image" && kind !== "audio") return failure(`unknown kind ${kind}`, performance.now() - t0, false);
      const hits = searchAssets(str(req, "query", ""), kind || null, num(req, "limit", 5));
      const artifacts = [];
      const results = [];
      for (const h of hits) {
        const entry = catalogueEntry(h.id)!;
        const art = await storeOutput(ctx.store, m, { ...req, constraints: { asset: h.id } }, [], entry.render(), entry.mediaType);
        results.push({ ...h, artifactId: art.id, bytes: art.bytes, digest: art.digest });
        artifacts.push(art);
      }
      const index = await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(JSON.stringify({ query: str(req, "query", ""), results })), "application/json");
      return { ok: true, artifacts: [index, ...artifacts], usage: localUsage(performance.now() - t0), limitations: hits.length ? [] : ["No catalogue asset matched; nothing was invented."] };
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const index = result.artifacts[0];
      if (!index) return { ok: false, problems: ["no index"] };
      const parsed = JSON.parse(new TextDecoder().decode((await ctx.store.bytes(index.id)) ?? new Uint8Array())) as { results: { license: string; artifactId: string }[] };
      const problems = parsed.results.filter((r) => r.license !== "original").map((r) => `${r.artifactId} is not an original asset`);
      return { ok: problems.length === 0, problems };
    },
    cancel: noopCancel,
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}

