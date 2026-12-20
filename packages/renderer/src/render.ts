import { GoalSchema, parseSiteSpec, RUNTIME_CONFIG_ID, type RenderOptions, type RenderSiteHTML, type SiteSpec } from "@intentos/contracts";
import { resolvePalette } from "./color";
import { courtSvg } from "./court";
import { BASE_CSS, tokenCss } from "./css";
import { esc, safeJson, svgDataUri } from "./escape";
import { LAYOUT_RENDERERS } from "./layouts";
import type { RuntimeConfig } from "./runtime/config";
import { RUNTIME_SHA256, RUNTIME_SOURCE } from "./runtime.generated";
import { cspHash } from "./sha256";
import type { Ctx } from "./shared";

export function runtimeScriptHash(): string {
  return `'sha256-${RUNTIME_SHA256}'`;
}

export { RUNTIME_SOURCE };

const MAX_SUPPLIED_SVG = 300_000;

export function usableSuppliedSvg(svg: string | null): boolean {
  if (typeof svg !== "string" || svg.length > MAX_SUPPLIED_SVG) return false;
  const s = svg.trim();
  return /^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(s) && /<\/svg>\s*$/i.test(s);
}

function csp(styleHash: string, withScript: boolean): string {
  return [
    "default-src 'none'",
    withScript ? `script-src ${runtimeScriptHash()}` : "script-src 'none'",
    `style-src ${styleHash}`,
    "img-src data:",
    "font-src data:",
    "connect-src 'none'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "manifest-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}

function doc(opts: { title: string; style: string; body: string; attrs: string; script: string | null }): string {
  return `<!doctype html>
<html lang="en"${opts.attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(csp(cspHash(opts.style), opts.script !== null))}">
<meta name="referrer" content="no-referrer">
<title>${esc(opts.title)}</title>
<style>${opts.style}</style>
</head>
<body>
${opts.body}
${opts.script ?? ""}
</body>
</html>
`;
}

export function errorPage(issues: string[]): string {
  const style = `body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f6f5f0;color:#191b1a}main{max-width:40rem;margin:10vh auto;padding:24px}h1{font-size:1.6rem;margin:0 0 .5em}li{margin:.3em 0;font-family:ui-monospace,monospace;font-size:.9rem;overflow-wrap:anywhere}`;
  const list = issues
    .slice(0, 12)
    .map((i) => `<li>${esc(i.slice(0, 240))}</li>`)
    .join("");
  return doc({
    title: "This page could not be built",
    style,
    attrs: ` data-render="error"`,
    script: null,
    body: `<main><h1>This page could not be built</h1><p>The site description did not pass its checks, so nothing was rendered. Fix these fields and try again:</p><ul>${list}</ul></main>`,
  });
}

export const renderSiteHTML: RenderSiteHTML = (rawSpec: SiteSpec, opts: RenderOptions) => {
  const parsed = parseSiteSpec(rawSpec);
  if (!parsed.ok) return errorPage(parsed.issues);
  const spec = parsed.spec;
  const mode = opts.mode === "export" || opts.mode === "playtest" ? opts.mode : "preview";
  const nonce = typeof opts.nonce === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(opts.nonce) ? opts.nonce : null;
  const goalParse = opts.goal ? GoalSchema.safeParse(opts.goal) : null;
  const goal = goalParse?.success ? goalParse.data : null;
  const pal = resolvePalette(spec.tokens);
  const supplied = opts.assets?.courtSvg ?? null;
  const court =
    spec.tokens.imagery === "court"
      ? usableSuppliedSvg(supplied)
        ? { uri: svgDataUri(supplied!.trim()), source: "supplied" as const }
        : { uri: svgDataUri(courtSvg(pal, { shuttle: true, title: `${spec.title} court diagram` })), source: "procedural" as const }
      : null;
  const ctx: Ctx = { spec, pal, court, mode };
  const layout = LAYOUT_RENDERERS[spec.layout](ctx);
  const effect=spec.tokens.motion==="none"?undefined:spec.scroll;
  const scrollCSS=effect?`@media(prefers-reduced-motion:no-preference){
    html{scroll-behavior:smooth}
    ${effect==="snap"?"html{scroll-snap-type:y proximity}main section,main article,[data-item],[data-row]{scroll-snap-align:start;scroll-margin-top:3rem}":""}
    ${effect==="depth"?"@supports(animation-timeline:scroll()){body{isolation:isolate}body::before{content:'';position:fixed;inset:-15vh 0;z-index:-1;pointer-events:none;background:repeating-linear-gradient(130deg,transparent 0 8rem,var(--accent) 8rem 12rem);opacity:.12;animation:depth linear both;animation-timeline:scroll(root)}@keyframes depth{to{transform:translateY(-24vh)}}}":""}
  }`:"";
  const style = `${tokenCss(spec, pal)}${BASE_CSS}${layout.css}${scrollCSS}`;
  const nav=effect?'<nav aria-label="Page navigation"><a href="#page-end">Go to end</a></nav>':"";
  const config: RuntimeConfig = { v: 1, spec, mode, nonce: mode === "export" ? null : nonce, goal, storageKey: `intentos:${spec.id}` };
  const attrs = ` data-layout="${spec.layout}" data-domain="${spec.domain}" data-motion="${spec.tokens.motion}" data-contrast="${spec.tokens.contrast}" data-imagery="${spec.tokens.imagery}" data-mode="${mode}" data-feedback="${spec.primaryAction.feedback}"`;
  const chrome = `<div id="io-point" role="status" hidden>Point mode: tap the part of the page that confused you.</div>
<div id="io-toast" aria-hidden="true"></div>
<div id="io-live" class="vh" role="status" aria-live="polite"></div>`;
  const script = `<script type="application/json" id="${RUNTIME_CONFIG_ID}">${safeJson(config)}</script>
<script>${RUNTIME_SOURCE}</script>`;
  return doc({ title: spec.title, style, attrs, body: `${nav}${layout.body}\n${chrome}${effect?'<a id="page-end" href="#">Back to top</a>':""}`, script });
};
