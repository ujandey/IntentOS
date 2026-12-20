import type { SiteSpec } from "@intentos/contracts";
import type { ResolvedPalette } from "./color";
import { fontFaceCss, fontStacks, TYPE_PAIRS } from "./fonts";

const r2 = (n: number) => Math.round(n * 1000) / 1000;

export function spacingPx(density: number): number {
  return Math.round((28 - 20 * density) * 10) / 10;
}

export function tokenCss(spec: SiteSpec, pal: ResolvedPalette): string {
  const t = spec.tokens;
  const stacks = fontStacks(t.typePair);
  const pair = TYPE_PAIRS[t.typePair];
  const fs = [-1, 0, 1, 2, 3, 4, 5, 6, 7].map((n) => (n < 0 ? `--fs-s:max(13px,${r2(t.typeScale ** n)}rem)` : `--fs-${n}:${r2(t.typeScale ** n)}rem`)).join(";");
  const dur = t.motion === "none" ? "0ms" : t.motion === "subtle" ? "160ms" : "320ms";
  return [
    fontFaceCss(t.typePair),
    `:root{--bg:${pal.bg};--surface:${pal.surface};--ink:${pal.ink};--muted:${pal.muted};--accent:${pal.accent};--accent-ink:${pal.accentInk};--accent-text:${pal.accentText};--line:${pal.line};--focus:${pal.focus};`,
    `--font-display:${stacks.display};--font-body:${stacks.body};--display-case:${pair.displayCase};--display-track:${pair.displayTracking};--display-weight:${pair.display.weight};--strong-weight:${pair.bodyStrong.weight};`,
    `--base:${t.baseSizePx}px;--scale:${t.typeScale};${fs};--sp:${spacingPx(t.density)}px;--radius:${t.radiusPx}px;--target:${spec.primaryAction.minTargetPx}px;--dur:${dur};--bw:${t.contrast === "high" ? "2px" : "1px"};color-scheme:${pal.isDark ? "dark" : "light"}}`,
  ].join("");
}

export const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box}
html{font-size:var(--base);-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font-body);line-height:1.5;overflow-wrap:break-word}
img,svg{max-width:100%;display:block}
h1,h2,h3,p,ul,ol,dl,dd,figure{margin:0}
ul,ol{padding:0;list-style:none}
button{font:inherit;color:inherit}
strong,b,th{font-weight:var(--strong-weight)}
a{color:var(--accent-text);text-underline-offset:.18em}
.vh{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
[hidden]{display:none!important}
.display{font-family:var(--font-display);font-weight:var(--display-weight);text-transform:var(--display-case);letter-spacing:var(--display-track);line-height:1}
.io-sample{display:flex;flex-wrap:wrap;gap:.35em;align-items:baseline;margin:0 0 calc(var(--sp)*1);padding:.45em .8em;border:var(--bw) dashed currentColor;border-radius:var(--radius);font-size:var(--fs-s);font-family:var(--font-body);text-transform:none;letter-spacing:0;line-height:1.35;width:fit-content;max-width:100%}
.io-storage{margin:calc(var(--sp)*.5) 0;font-size:var(--fs-s);color:var(--muted)}
.pa{display:inline-flex;align-items:center;justify-content:center;gap:.45em;min-height:var(--target);min-width:var(--target);padding:0 .9em;border:var(--bw) solid var(--accent-text);border-radius:var(--radius);background:transparent;color:var(--accent-text);cursor:pointer;font-family:var(--font-body);font-weight:var(--strong-weight);font-size:var(--fs-s);line-height:1.1;text-transform:none;letter-spacing:.01em;vertical-align:middle;flex:none;transition:background-color var(--dur),color var(--dur),transform var(--dur)}
.pa--icon-only{padding:0;width:var(--target);height:var(--target)}
.pa-icon{width:1.25em;height:1.25em;flex:none}
.pa--icon-only .pa-icon{width:min(1.4em,calc(var(--target) * .62));height:min(1.4em,calc(var(--target) * .62))}
.pa .i-shape{fill:none}
.pa[aria-pressed=true]{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.pa[aria-pressed=true] .i-shape{fill:currentColor}
.pa .i-on{display:none}.pa[aria-pressed=true] .i-on{display:inline}.pa[aria-pressed=true] .i-off{display:none}
.pa:hover{background:color-mix(in srgb,var(--accent) 14%,transparent)}
.pa[aria-pressed=true]:hover{background:var(--accent)}
.pa--inline{margin-inline-start:.5em}
.pa--row-end{margin-inline-start:auto}
.pa--card-footer{width:100%}
.pa-foot{margin-top:calc(var(--sp)*.75);padding-top:calc(var(--sp)*.6);border-top:var(--bw) solid var(--line)}
.pa-note{display:inline-block;min-height:1.3em;font-size:var(--fs-s);font-weight:var(--strong-weight);color:var(--accent-text);font-family:var(--font-body);text-transform:none;letter-spacing:0}
.pa-note:empty{display:none}
.is-on .on-tag{display:inline-flex}
.on-tag{display:none;align-items:center;font-size:var(--fs-s);font-family:var(--font-body);font-weight:var(--strong-weight);text-transform:uppercase;letter-spacing:.08em;padding:.1em .5em;border-radius:var(--radius);background:var(--accent);color:var(--accent-ink);line-height:1.5}
#io-toast{position:fixed;left:50%;bottom:calc(var(--sp) + 12px);z-index:20;transform:translate(-50%,140%);opacity:0;max-width:min(92vw,28rem);padding:.75em 1.1em;border-radius:var(--radius);background:var(--ink);color:var(--bg);font-family:var(--font-body);font-weight:var(--strong-weight);box-shadow:0 10px 30px rgba(0,0,0,.25);transition:transform var(--dur),opacity var(--dur);pointer-events:none}
#io-toast.is-shown{transform:translate(-50%,0);opacity:1}
#io-point{position:fixed;inset:0 0 auto 0;z-index:30;padding:.7em 1em;background:var(--ink);color:var(--bg);font-family:var(--font-body);font-weight:var(--strong-weight);text-align:center}
.is-pointing [data-cid]{cursor:crosshair}
.is-pointing [data-cid]:hover{outline:3px dashed var(--accent-text);outline-offset:2px}
.is-pointing body{box-shadow:inset 0 0 0 6px var(--accent)}
.is-highlighted{outline:4px solid var(--focus)!important;outline-offset:4px;animation:io-pulse calc(var(--dur) * 6) ease-in-out 2}
@keyframes io-pulse{50%{outline-offset:10px}}
.pa.is-pop{animation:io-pop calc(var(--dur) * 1.4) ease-out}
@keyframes io-pop{40%{transform:scale(1.14)}}
[data-motion=lively] .rise{animation:io-rise 520ms cubic-bezier(.2,.7,.2,1) both}
[data-motion=lively] .rise:nth-child(2){animation-delay:60ms}[data-motion=lively] .rise:nth-child(3){animation-delay:120ms}[data-motion=lively] .rise:nth-child(4){animation-delay:180ms}[data-motion=lively] .rise:nth-child(n+5){animation-delay:240ms}
@keyframes io-rise{from{opacity:0;transform:translateY(14px)}}
[data-motion=none] *,[data-motion=none] *::before,[data-motion=none] *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
[data-contrast=high] a{text-decoration-thickness:2px}
[data-contrast=high] :focus-visible{outline-width:4px}
`;
