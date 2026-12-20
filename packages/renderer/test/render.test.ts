import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LAYOUTS, PATCHABLE_PATHS, SAMPLE_GOAL, SAMPLE_SHOP, SAMPLE_TOURNAMENT, type PatchPath, type RenderOptions, type SiteSpec } from "@intentos/contracts";
import { describe, expect, it } from "vitest";
import { generate as generateFonts } from "../scripts/build-fonts.mjs";
import { generate as generateRuntime } from "../scripts/build-runtime.mjs";
import { contrast, courtSvg, embeddedFontBytes, LAYOUT_INFO, renderSiteHTML, resolvePalette, RUNTIME_SOURCE, runtimeScriptHash, TYPE_PAIRS } from "../src";
import { cspHash } from "../src/sha256";
import { ALL, SAMPLE_CONTENT } from "./fixtures";

const EXPORT: RenderOptions = { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } };
const render = (spec: SiteSpec, opts: Partial<RenderOptions> = {}) => renderSiteHTML(spec, { ...EXPORT, ...opts });
const nodeHash = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
const between = (html: string, open: string, close: string) => {
  const i = html.indexOf(open);
  return html.slice(i + open.length, html.indexOf(close, i + open.length));
};
const executableScript = (html: string) => between(html, "<script>", "</script>");
const style = (html: string) => between(html, "<style>", "</style>");

describe("escaping", () => {
  const hostile: SiteSpec = {
    ...SAMPLE_TOURNAMENT,
    title: `<script>alert(1)</script>`,
    tagline: `"><img src=x onerror=alert(2)>`,
    content: {
      ...(SAMPLE_TOURNAMENT.content as Extract<SiteSpec["content"], { kind: "tournament" }>),
      fixtures: [{ id: "m1", round: "R1", category: "</script><script>alert(3)</script>", a: "Robert'); DROP TABLE", b: "&amp; B", time: null, court: null }],
    },
  };

  it.each(Object.keys(ALL))("renders injection-like text inertly in %s", (layout) => {
    const domain = (Object.entries(LAYOUTS).find(([, ls]) => (ls as readonly string[]).includes(layout))![0]);
    if (domain !== "tournament") return;
    const html = render({ ...hostile, layout: layout as SiteSpec["layout"] });
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&amp;amp; B");
    expect(html.match(/<script/g)).toHaveLength(2);
    const json = between(html, `<script type="application/json" id="intentos-config">`, "</script>");
    expect(json).toContain("\\u003c/script\\u003e\\u003cscript\\u003ealert(3)");
    expect(JSON.parse(json).spec.title).toBe("<script>alert(1)</script>");
  });
});

describe("content security policy", () => {
  it("has a strict CSP meta with no network and matching hashes", () => {
    const html = render(SAMPLE_TOURNAMENT);
    const meta = between(html, `<meta http-equiv="Content-Security-Policy" content="`, `">`).replace(/&#39;/g, "'");
    expect(meta).toContain("default-src 'none'");
    expect(meta).toContain("connect-src 'none'");
    expect(meta).toContain("img-src data:");
    expect(meta).toContain("font-src data:");
    expect(meta).toContain("form-action 'none'");
    expect(meta).toContain(`script-src ${nodeHash(executableScript(html))}`);
    expect(meta).toContain(`style-src ${nodeHash(style(html))}`);
    expect(html).not.toMatch(/(src|href)="https?:/);
    expect(html).not.toMatch(/url\((?!data:)/);
  });

  it("keeps the runtime script byte-identical across specs, nonces, goals and modes", () => {
    const a = executableScript(render(SAMPLE_TOURNAMENT, { mode: "preview", nonce: "nonce-aaaa-1111", goal: SAMPLE_GOAL }));
    const b = executableScript(render({ ...SAMPLE_SHOP, revision: 7 }, { mode: "playtest", nonce: "other-nonce-2222" }));
    const c = executableScript(render(SAMPLE_CONTENT, { mode: "export" }));
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(a).toBe(RUNTIME_SOURCE);
    expect(runtimeScriptHash()).toBe(nodeHash(RUNTIME_SOURCE));
  });

  it("computes the same sha256 as node", () => {
    for (const s of ["", "abc", "é ₹ 🏸", "x".repeat(1000)]) expect(cspHash(s)).toBe(nodeHash(s));
  });
});

describe("invalid input", () => {
  it("returns an inert error page for an invalid spec", () => {
    const html = render({ ...SAMPLE_TOURNAMENT, layout: "shelf" } as SiteSpec);
    expect(html).toContain(`data-render="error"`);
    expect(html).toContain("This page could not be built");
    expect(html).toContain("layout: layout shelf is not available for tournament");
    expect(html).not.toContain("<script");
    expect(html).toContain("script-src &#39;none&#39;");
  });

  it("escapes unknown-key issues on the error page", () => {
    const html = render({ ...SAMPLE_TOURNAMENT, "<b>": 1 } as unknown as SiteSpec);
    expect(html).toContain(`data-render="error"`);
    expect(html).not.toContain("<b>");
  });

  it("drops an invalid nonce and an invalid goal", () => {
    const html = render(SAMPLE_TOURNAMENT, { mode: "preview", nonce: "bad nonce <x>", goal: { kind: "saved" } as never });
    const cfg = JSON.parse(between(html, `id="intentos-config">`, "</script>"));
    expect(cfg.nonce).toBeNull();
    expect(cfg.goal).toBeNull();
  });
});

const ALT: Record<PatchPath, string | number | boolean> = {
  "primaryAction.label": "Keep this",
  "primaryAction.showLabel": true,
  "primaryAction.icon": "bookmark",
  "primaryAction.placement": "row-end",
  "primaryAction.minTargetPx": 48,
  "primaryAction.feedback": "toast",
  "tokens.motion": "none",
  "tokens.contrast": "high",
  "tokens.density": 0.9,
  "tokens.typeScale": 1.5,
  "tokens.baseSizePx": 19,
  "tokens.radiusPx": 18,
  "tokens.typePair": "serif-news",
  "tokens.palette.accent": "#33aa77",
  "tokens.palette.accentInk": "#ffffff",
  layout: "poster",
};

const EXPECT: Record<PatchPath, string> = {
  "primaryAction.label": "Keep this: Player A vs Player B",
  "primaryAction.showLabel": `<span class="pa-label">Save</span>`,
  "primaryAction.icon": `data-icon="bookmark"`,
  "primaryAction.placement": `class="pa pa--row-end pa--icon-only"`,
  "primaryAction.minTargetPx": "--target:48px",
  "primaryAction.feedback": `data-feedback="toast"`,
  "tokens.motion": `data-motion="none"`,
  "tokens.contrast": `data-contrast="high"`,
  "tokens.density": "--sp:10px",
  "tokens.typeScale": "--fs-2:2.25rem",
  "tokens.baseSizePx": "--base:19px",
  "tokens.radiusPx": "--radius:18px",
  "tokens.typePair": `font-family:"DM Serif Display"`,
  "tokens.palette.accent": "--accent:#33aa77",
  "tokens.palette.accentInk": "--accent-ink:#ffffff",
  layout: `<div class="poster">`,
};

function withPath(spec: SiteSpec, path: PatchPath, value: unknown): SiteSpec {
  const draft = structuredClone(spec) as unknown as Record<string, Record<string, unknown>>;
  const keys = path.split(".");
  let o: Record<string, unknown> = draft;
  for (const k of keys.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[keys.at(-1)!] = value;
  return draft as unknown as SiteSpec;
}

describe("patchable paths", () => {
  const base = render(SAMPLE_TOURNAMENT);
  it.each(PATCHABLE_PATHS)("%s produces a visible change", (path) => {
    expect(base).not.toContain(EXPECT[path]);
    const html = render(withPath(SAMPLE_TOURNAMENT, path, ALT[path]));
    expect(html).not.toContain(`data-render="error"`);
    expect(html).not.toBe(base);
    expect(html).toContain(EXPECT[path]);
  });

  it("places the action in a different container for each placement", () => {
    const where = (placement: "inline" | "row-end" | "card-footer") => {
      const html = render(withPath(SAMPLE_TOURNAMENT, "primaryAction.placement", placement));
      return html.includes(`<div class="pa-foot"><button`) ? "footer" : html.includes(`</div>\n<p class="slot-meta">`) && /<\/div>\n<p class="slot-meta"><span>Quarter-final<\/span><span>Men&#39;s singles<\/span><button/.test(html) ? "inline" : "end";
    };
    expect(where("inline")).toBe("inline");
    expect(where("row-end")).toBe("end");
    expect(where("card-footer")).toBe("footer");
  });

  it("raises contrast measurably in high contrast mode", () => {
    const std = resolvePalette(SAMPLE_SHOP.tokens);
    const high = resolvePalette({ ...SAMPLE_SHOP.tokens, contrast: "high" });
    expect(contrast(high.ink, high.bg)).toBeGreaterThan(contrast(std.ink, std.bg));
    expect(contrast(high.muted, high.bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(std.muted, std.bg)).toBeLessThan(7);
    expect(render({ ...SAMPLE_SHOP, tokens: { ...SAMPLE_SHOP.tokens, contrast: "high" } })).toContain("--bw:2px");
  });

  it("disables all animation when motion is none", () => {
    const html = render(withPath(SAMPLE_TOURNAMENT, "tokens.motion", "none"));
    expect(html).toContain("--dur:0ms");
    expect(html).toContain("[data-motion=none] *,[data-motion=none] *::before,[data-motion=none] *::after{animation:none!important;transition:none!important");
    expect(html).toContain("@media (prefers-reduced-motion:reduce)");
  });
});

describe("content fidelity", () => {
  it("renders null event fields as absent and present ones as text", () => {
    for (const layout of LAYOUTS.tournament) {
      const html = render({ ...SAMPLE_TOURNAMENT, layout });
      expect(html).not.toContain("Where");
      expect(html).not.toContain("When");
      const withVenue = render({ ...SAMPLE_TOURNAMENT, layout, content: { ...SAMPLE_TOURNAMENT.content, event: { name: "Campus Night Smash", venue: "Hall B", dateText: null, organiser: null } } as SiteSpec["content"] });
      expect(withVenue).toContain("Hall B");
    }
  });

  it("marks sample data and omits the mark for real data", () => {
    expect(render(SAMPLE_SHOP)).toContain("<strong>Sample data.</strong>");
    expect(render({ ...SAMPLE_SHOP, content: { ...SAMPLE_SHOP.content, sample: false } as SiteSpec["content"] })).not.toContain("Sample data.");
  });

  it("uses every fixture, item and section", () => {
    for (const [layout, spec] of Object.entries(ALL)) {
      const html = render(spec);
      const c = spec.content;
      const ids = c.kind === "tournament" ? c.fixtures.map((f) => f.id) : c.kind === "shop" ? c.items.map((i) => i.id) : c.sections.map((s) => s.id);
      for (const id of ids) expect(html, `${layout} ${id}`).toMatch(new RegExp(`data-(row|cid)="(row|section):${id}"`));
    }
  });
});

describe("court svg", () => {
  it("is deterministic and uses court proportions", () => {
    const a = courtSvg(SAMPLE_TOURNAMENT.tokens.palette);
    expect(a).toBe(courtSvg(SAMPLE_TOURNAMENT.tokens.palette));
    expect(a.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1460 730"`)).toBe(true);
    expect(a).toContain(`<rect x="60" y="60" width="1340" height="610"`);
    expect(a).toContain(`<rect x="530" y="58" width="4" height="614"/>`);
    expect(courtSvg(SAMPLE_TOURNAMENT.tokens.palette, { orientation: "portrait" })).toContain(`viewBox="0 0 730 1460"`);
    expect(() => courtSvg({ ...SAMPLE_TOURNAMENT.tokens.palette, ink: "red" })).toThrow("palette.ink");
  });

  it("uses a supplied svg and falls back when it is missing or broken", () => {
    const supplied = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`;
    expect(render(SAMPLE_TOURNAMENT, { assets: { courtSvg: supplied } })).toContain(`data-court-source="supplied"`);
    expect(render(SAMPLE_TOURNAMENT, { assets: { courtSvg: null } })).toContain(`data-court-source="procedural"`);
    expect(render(SAMPLE_TOURNAMENT, { assets: { courtSvg: "<html>not svg" } })).toContain(`data-court-source="procedural"`);
  });
});

describe("generated files", () => {
  it("runtime bundle is not stale", async () => {
    expect(readFileSync(join(import.meta.dirname, "../src/runtime.generated.ts"), "utf8")).toBe(await generateRuntime());
  });
  it("font module is not stale", () => {
    expect(readFileSync(join(import.meta.dirname, "../src/fonts.generated.ts"), "utf8")).toBe(generateFonts());
  });
  it("embeds a sensible amount of font data per type pair", () => {
    for (const pair of Object.keys(TYPE_PAIRS) as (keyof typeof TYPE_PAIRS)[]) {
      const bytes = embeddedFontBytes(pair);
      expect(bytes).toBeGreaterThan(40_000);
      expect(bytes).toBeLessThan(80_000);
    }
  });
});

describe("layout info", () => {
  it("describes every layout", () => {
    expect(Object.keys(LAYOUT_INFO).sort()).toEqual([...LAYOUTS.tournament, ...LAYOUTS.shop, ...LAYOUTS.content].sort());
    expect(new Set(Object.values(LAYOUT_INFO).map((l) => l.signature)).size).toBe(9);
  });
});
