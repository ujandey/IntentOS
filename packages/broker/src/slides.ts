import { z } from "zod";

export const SlideOutlineSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(200).optional(),
  slides: z
    .array(
      z.strictObject({
        heading: z.string().trim().min(1).max(120),
        points: z.array(z.string().trim().min(1).max(240)).max(6),
        note: z.string().trim().max(400).optional(),
      }),
    )
    .min(1)
    .max(30),
  tone: z.enum(["plain", "formal"]).optional(),
});
export type SlideOutline = z.infer<typeof SlideOutlineSchema>;

export interface SlideTheme {
  bg: string;
  ink: string;
  accent: string;
  muted: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function slidesHtml(outline: SlideOutline, theme: SlideTheme): string {
  const formal = outline.tone === "formal";
  const family = formal ? `Georgia, "Times New Roman", serif` : `system-ui, -apple-system, "Segoe UI", sans-serif`;
  const sections = [
    `<section class="slide title" id="s1" aria-label="Slide 1"><h1>${esc(outline.title)}</h1>${outline.subtitle ? `<p class="sub">${esc(outline.subtitle)}</p>` : ""}</section>`,
    ...outline.slides.map(
      (s, i) =>
        `<section class="slide" id="s${i + 2}" aria-label="Slide ${i + 2}"><h2>${esc(s.heading)}</h2>${s.points.length ? `<ul>${s.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}${s.note ? `<aside class="note">${esc(s.note)}</aside>` : ""}</section>`,
    ),
  ];
  const total = sections.length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(outline.title)}</title>
<style>
:root{--bg:${theme.bg};--ink:${theme.ink};--accent:${theme.accent};--muted:${theme.muted}}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--bg);color:var(--ink);font-family:${family}}
.slide{display:none;min-height:100vh;padding:8vh 9vw;flex-direction:column;justify-content:center;gap:2rem}
.slide.active{display:flex}
h1{font-size:clamp(2.4rem,6vw,5rem);line-height:1.05;margin:0;font-weight:${formal ? 600 : 800}}
h2{font-size:clamp(1.8rem,4vw,3.2rem);line-height:1.1;margin:0;border-bottom:${formal ? "1px" : "4px"} solid var(--accent);padding-bottom:.5rem;max-width:30ch}
.sub{font-size:1.4rem;color:var(--muted);margin:0;max-width:50ch}
ul{font-size:clamp(1.1rem,2vw,1.6rem);line-height:1.5;margin:0;padding-left:1.2em;max-width:55ch}
li+li{margin-top:.6em}
.note{color:var(--muted);font-size:1rem}
.counter{position:fixed;right:2vw;bottom:2vh;color:var(--muted);font:14px/1 ui-monospace,monospace}
@media print{
  @page{size:landscape;margin:0}
  .slide{display:flex!important;break-after:page;page-break-after:always;min-height:100vh}
  .counter{display:none}
}
@media (prefers-reduced-motion:no-preference){.slide.active{animation:in .2s ease-out}@keyframes in{from{opacity:.4}to{opacity:1}}}
</style>
</head>
<body>
<main id="deck" data-slide-count="${total}">
${sections.join("\n")}
</main>
<div class="counter" aria-live="polite"><span id="cur">1</span> / ${total}</div>
<script>
(function(){
var slides=document.querySelectorAll('.slide');var i=0;
function show(n){i=Math.max(0,Math.min(slides.length-1,n));for(var k=0;k<slides.length;k++){slides[k].classList.toggle('active',k===i);slides[k].setAttribute('aria-hidden',k===i?'false':'true');}document.getElementById('cur').textContent=String(i+1);try{history.replaceState(null,'','#s'+(i+1));}catch(e){}}
document.addEventListener('keydown',function(e){
if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' '){e.preventDefault();show(i+1);}
else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();show(i-1);}
else if(e.key==='Home'){e.preventDefault();show(0);}
else if(e.key==='End'){e.preventDefault();show(slides.length-1);}
});
var m=/^#s(\\d+)$/.exec(location.hash);show(m?parseInt(m[1],10)-1:0);
})();
</script>
</body>
</html>
`;
}

