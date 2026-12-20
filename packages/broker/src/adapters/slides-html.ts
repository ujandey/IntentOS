import type { Adapter } from "@intentos/contracts";
import { SlideOutlineSchema, slidesHtml, type SlideOutline } from "../slides";
import { paletteFrom } from "../palette";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, noopCancel, storeOutput, str } from "./common";

export const OUTLINE_MIME = "application/vnd.intentos.slide-outline+json";

function outlineFromConstraints(c: Record<string, string | number | boolean>): unknown {
  const title = typeof c.title === "string" ? c.title : undefined;
  const slides: { heading: string; points: string[] }[] = [];
  for (let n = 1; n <= 12; n++) {
    const raw = c[`slide${n}`];
    if (typeof raw !== "string") continue;
    const [heading, ...points] = raw.split("|").map((s) => s.trim());
    slides.push({ heading: heading ?? "", points: points.filter(Boolean) });
  }
  return { title, subtitle: typeof c.subtitle === "string" ? c.subtitle : undefined, slides, tone: c.tone === "formal" ? "formal" : "plain" };
}

export function slidesHtmlAdapter(ctx: AdapterContext): RegisteredAdapter {
  const m = manifest({
    id: "slides-html.local",
    provider: "IntentOS slides",
    version: "0.1.0",
    operations: ["slides.html"],
    inputTypes: [],
    outputTypes: ["text/html"],
    transport: "library",
    license: "original",
    timeoutMs: 2_000,
  });
  const adapter: Adapter = {
    manifest: m,
    probe: async () => available("template renderer in this package"),
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      signal.throwIfAborted();
      const outlineArt = inputs.find((a) => a.mediaType === OUTLINE_MIME);
      let raw: unknown;
      if (outlineArt) {
        const bytes = await ctx.store.bytes(outlineArt.id);
        try {
          raw = JSON.parse(new TextDecoder().decode(bytes ?? new Uint8Array()));
        } catch {
          return failure("outline artifact is not valid JSON", performance.now() - t0, false);
        }
      } else raw = outlineFromConstraints(req.constraints);
      const parsed = SlideOutlineSchema.safeParse(raw);
      if (!parsed.success) return failure(`outline invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, performance.now() - t0, false);
      const outline: SlideOutline = { ...parsed.data, tone: req.constraints.tone === "formal" ? "formal" : parsed.data.tone };
      const p = paletteFrom(req);
      const html = slidesHtml(outline, { bg: p.bg, ink: p.ink, accent: p.accent, muted: p.muted });
      const art = await storeOutput(ctx.store, m, req, inputs, new TextEncoder().encode(html), "text/html");
      return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations: str(req, "format", "html") !== "html" ? ["Only HTML slides are produced; PPTX is not implemented."] : [] };
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) {
        const html = new TextDecoder().decode((await ctx.store.bytes(a.id)) ?? new Uint8Array());
        const count = (html.match(/<section class="slide/g) ?? []).length;
        const declared = Number(/data-slide-count="(\d+)"/.exec(html)?.[1]);
        if (count === 0 || count !== declared) problems.push(`slide count ${count} does not match declared ${declared}`);
        if (!html.includes("@media print")) problems.push("missing print styles");
        if (!html.includes("ArrowRight")) problems.push("missing keyboard navigation");
        if (/<(?:script|link|img|iframe)\b[^>]*\s(?:src|href)=/i.test(html)) problems.push("references external resources");
      }
      return { ok: problems.length === 0, problems };
    },
    cancel: noopCancel,
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}

