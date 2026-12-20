import type { Palette } from "@intentos/contracts";
import { cspHash } from "@intentos/renderer";
import { BUNDLED_NOTICE, PRACTICE_RUNTIME } from "./runtime.generated";

export interface PracticeHtmlOptions {
  palette: Palette;
  title: string;
  seed: number;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const KEYS = ["bg", "surface", "ink", "muted", "accent", "accentInk"] as const;
const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);
const safeJson = (v: unknown) =>
  JSON.stringify(v)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

export const PRACTICE_CSS = `
:root{--paper:#F6F5F0;--ink:#191B1A;--cobalt:#2444CF;--muted:#55585A;--rule:#191B1A;color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;height:100%;overflow:hidden;background:var(--paper);color:var(--ink);font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
canvas#stage{position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:manipulation;cursor:pointer}
.hud{position:fixed;inset:0;display:flex;flex-direction:column;pointer-events:none}
.hud>*{pointer-events:auto}
.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 24px;padding:8px 16px;background:var(--paper);border-bottom:1px solid var(--rule)}
.id{display:flex;align-items:center;gap:12px;min-width:0}
.tag{font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--cobalt);border:1px solid var(--cobalt);padding:5px 7px;white-space:nowrap}
h1{font-size:16px;font-weight:650;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.score{display:flex;gap:20px;margin:0}
.score div{display:flex;flex-direction:column;align-items:flex-end}
.score dt{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.score dd{margin:0;font:700 22px/1.1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}
.mid{flex:1;display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 16px;pointer-events:none}
.mid>*{pointer-events:auto}
#status{margin:0;max-width:36rem;padding:6px 12px;background:var(--paper);border:1px solid var(--rule);font:600 15px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;text-align:center}
#status[data-kind=hit],#status[data-kind=in]{background:var(--cobalt);border-color:var(--cobalt);color:#fff}
#notes{display:flex;flex-direction:column;gap:6px;align-items:center}
#notes:empty{display:none}
.note{margin:0;max-width:36rem;padding:6px 12px;background:#fff;border:1px solid var(--rule);border-left:4px solid var(--cobalt);font-size:14px}
.bottom{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 16px;background:var(--paper);border-top:1px solid var(--rule)}
.group{display:flex;align-items:center;gap:4px}
.label{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-right:4px}
button{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--ink);border-radius:2px;background:var(--paper);color:var(--ink);font:inherit;font-weight:550;cursor:pointer}
button:hover{background:#ECEBE4}
button[aria-pressed=true]{background:var(--ink);color:var(--paper)}
button:disabled{cursor:not-allowed;color:var(--muted);border-color:var(--muted);background:var(--paper)}
button:focus-visible{outline:3px solid var(--cobalt);outline-offset:2px}
#swing{background:var(--cobalt);border-color:var(--cobalt);color:#fff;font-weight:700;min-width:132px;font-size:16px}
#swing:hover{background:#1B37AE}
#speed-value{display:inline-block;min-width:4.2em;text-align:center;font:600 15px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}
.keys{margin:0 0 0 auto;font-size:13px;color:var(--muted)}
kbd{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;border:1px solid var(--muted);border-radius:2px;padding:1px 4px;color:var(--ink);background:#fff}
html[data-mode="2d"] .camera{display:none}
@media (max-width:720px){.keys{display:none}.top{padding:6px 12px}.bottom{padding:8px 12px;gap:6px 8px}.score{gap:14px}.score dd{font-size:18px}button{padding:0 10px}#swing{flex:1 1 100%;order:-1}.label{display:none}}
@media (max-width:380px){.tag{font-size:10px;padding:4px 5px}h1{font-size:15px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`.trim();

function csp(scriptHash: string, styleHash: string): string {
  return [
    "default-src 'none'",
    `script-src ${scriptHash}`,
    `style-src ${styleHash}`,
    "img-src 'none'",
    "font-src 'none'",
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

export function practiceScriptHash(): string {
  return cspHash(PRACTICE_RUNTIME);
}

export function renderPracticeHTML(opts: PracticeHtmlOptions): string {
  for (const k of KEYS) if (typeof opts.palette?.[k] !== "string" || !HEX.test(opts.palette[k])) throw new Error(`palette.${k} must be a #rrggbb colour`);
  if (typeof opts.title !== "string") throw new Error("title must be a string");
  if (!Number.isInteger(opts.seed) || opts.seed < 0 || opts.seed > 0xffffffff) throw new Error("seed must be an integer from 0 to 4294967295");
  const title = opts.title.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80) || "Badminton practice";
  const palette = Object.fromEntries(KEYS.map((k) => [k, opts.palette[k]]));
  const config = safeJson({ palette, title, seed: opts.seed });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(csp(practiceScriptHash(), cspHash(PRACTICE_CSS)))}">
<meta name="referrer" content="no-referrer">
<title>${esc(title)} - practice prototype</title>
<style>${PRACTICE_CSS}</style>
</head>
<body>
<canvas id="stage" aria-label="Badminton practice court. Click or tap to swing." role="img"></canvas>
<div class="hud">
<header class="top">
<div class="id"><span class="tag">Practice prototype</span><h1>${esc(title)}</h1></div>
<dl class="score" aria-label="Score">
<div><dt>Points</dt><dd id="s-points">0</dd></div>
<div><dt>Rally</dt><dd id="s-rally">0</dd></div>
<div><dt>Best</dt><dd id="s-best">0</dd></div>
<div><dt>Misses</dt><dd id="s-misses">0</dd></div>
</dl>
</header>
<main class="mid">
<p id="status" role="status" aria-live="polite">Get ready. The feeder serves in a moment</p>
<div id="notes"></div>
</main>
<footer class="bottom" aria-label="Controls">
<button type="button" id="swing">Swing</button>
<div class="group camera" role="group" aria-label="Camera"><span class="label">Camera</span><button type="button" data-camera="behind" aria-pressed="true">Behind</button><button type="button" data-camera="side" aria-pressed="false">Side</button><button type="button" data-camera="top" aria-pressed="false">Top</button></div>
<div class="group" role="group" aria-label="Speed"><span class="label">Speed</span><button type="button" id="speed-down" aria-label="Slower">-</button><span id="speed-value" aria-live="polite">1.00x</span><button type="button" id="speed-up" aria-label="Faster">+</button></div>
<button type="button" id="reset">Reset</button>
<button type="button" id="sound" aria-pressed="true">Sound on</button>
<button type="button" id="glb">Download 3D model (.glb)</button>
<p class="keys"><kbd>Space</kbd> swing <kbd>R</kbd> reset <kbd>1</kbd>-<kbd>3</kbd> camera <kbd>+</kbd> <kbd>-</kbd> speed</p>
</footer>
</div>
<script type="application/json" id="practice-config">${config}</script>
<!--
${BUNDLED_NOTICE}
-->
<script>${PRACTICE_RUNTIME}</script>
</body>
</html>
`;
}
