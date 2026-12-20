import { componentId, type FlexContent, type Section } from "@intentos/contracts";
import { esc } from "../escape";
import { heroArt, note, paragraphs, rowAttrs, sampleNote, slot, storageNote, type Ctx, type LayoutOutput } from "../shared";

const content = (ctx: Ctx) => ctx.spec.content as FlexContent;

export function actionTargets(ctx: Ctx): Set<string> {
  const s = content(ctx).sections;
  const ctas = s.filter((x) => x.kind === "cta").map((x) => x.id);
  return new Set(ctas.length ? ctas : [s[0]!.id]);
}

function heroOf(ctx: Ctx): Section | null {
  const first = content(ctx).sections[0]!;
  return first.kind === "hero" ? first : null;
}

function faqItems(items: string[]): string {
  return items
    .map((it) => {
      const q = it.indexOf("?");
      if (q > 0 && q < it.length - 1) return `<details class="faq"><summary>${esc(it.slice(0, q + 1))}</summary><p>${esc(it.slice(q + 1).trim())}</p></details>`;
      return `<p class="faq-plain">${esc(it)}</p>`;
    })
    .join("");
}

function listItems(items: string[], ordered: boolean): string {
  if (!items.length) return "";
  const tag = ordered ? "ol" : "ul";
  return `<${tag} class="sec-list">${items.map((i) => `<li>${esc(i)}</li>`).join("")}</${tag}>`;
}

const rsvpDone = (ctx: Ctx) =>
  `<p class="rsvp-done" data-rsvp-done hidden>Response recorded${ctx.mode === "export" ? " on this device only. Nothing was sent anywhere." : "."}</p>`;

function sectionInner(ctx: Ctx, s: Section, isTarget: boolean, headingTag: "h1" | "h2", headCls: string, ordered: boolean): string {
  const ctx2 = s.heading;
  const head = `<div class="sec-head"><${headingTag} class="${headCls} display" data-cid="${esc(componentId("heading", s.id))}">${esc(s.heading)}</${headingTag}>${isTarget ? slot(ctx, "row-end", s.id, ctx2) : ""}</div>`;
  let body = paragraphs(s.body, "sec-p");
  if (isTarget && ctx.spec.primaryAction.placement === "inline") body += `<p class="sec-inline">${slot(ctx, "inline", s.id, ctx2)}</p>`;
  if (s.kind === "faq") body += faqItems(s.items);
  else body += listItems(s.items, ordered && s.kind === "list");
  const foot = isTarget ? `${slot(ctx, "card-footer", s.id, ctx2, (b) => `<div class="pa-foot">${b}</div>`)}<p class="sec-status">${note(ctx, s.id)}</p>${rsvpDone(ctx)}` : "";
  return head + body + foot;
}

function attrs(ctx: Ctx, s: Section, isTarget: boolean, cls: string): string {
  return isTarget ? `${rowAttrs(ctx, s.id, `${cls} kind-${s.kind}`)}` : `class="${cls} kind-${s.kind}" data-cid="${esc(componentId("section", s.id))}"`;
}

export function editorial(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const targets = actionTargets(ctx);
  const hero = heroOf(ctx);
  const rest = hero ? c.sections.slice(1) : c.sections;
  const heroHtml = hero
    ? `<header ${attrs(ctx, hero, targets.has(hero.id), "ed-hero")} id="s-${esc(hero.id)}"><p class="ed-site">${esc(ctx.spec.title)}</p>${sampleNote(ctx)}${sectionInner(ctx, hero, targets.has(hero.id), "h1", "ed-title", true)}${ctx.spec.tagline ? `<p class="ed-dek">${esc(ctx.spec.tagline)}</p>` : ""}</header>`
    : `<header class="ed-hero"><div class="sec-head">${sampleNote(ctx)}<h1 class="ed-title display" data-cid="heading:title">${esc(ctx.spec.title)}</h1></div>${ctx.spec.tagline ? `<p class="ed-dek">${esc(ctx.spec.tagline)}</p>` : ""}</header>`;
  const secs = rest
    .map((s) => `<section ${attrs(ctx, s, targets.has(s.id), "ed-sec")} id="s-${esc(s.id)}">${sectionInner(ctx, s, targets.has(s.id), "h2", "ed-h", true)}</section>`)
    .join("");
  const body = `<div class="ed">
<article class="ed-article">${heroHtml}${heroArt(ctx, "ed-art", ctx.spec.id)}${storageNote(ctx)}${secs}</article>
</div>`;
  const css = `
.ed{padding:calc(var(--sp)*2) clamp(16px,6vw,72px) calc(var(--sp)*3)}
.ed-article{max-width:44rem;margin:0 auto}
.ed-hero{padding-bottom:calc(var(--sp)*1.2);border-bottom:var(--bw) solid var(--ink)}
.ed-site{font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.2em;font-weight:var(--strong-weight);margin-bottom:calc(var(--sp)*1)}
.ed-title{font-size:clamp(var(--fs-4),10vw,var(--fs-7));line-height:.98;margin-bottom:.2em}
.ed-hero .sec-p{font-size:var(--fs-1);line-height:1.4;color:var(--muted)}
.ed-dek{font-size:var(--fs-1);font-style:italic;margin-top:.5em}
.ed-art{margin:calc(var(--sp)*1.4) 0 0}.ed-art img{width:100%;height:auto;border-radius:var(--radius)}
.ed-sec{padding:calc(var(--sp)*1.4) 0;border-bottom:var(--bw) solid var(--line)}
.ed-h{font-size:var(--fs-3);line-height:1.08;margin-bottom:.45em}
.sec-head{display:flex;gap:.8em;align-items:flex-start;justify-content:space-between}
.sec-head>:first-child{flex:1;min-width:0}
.sec-p{font-size:var(--fs-0);line-height:1.65;max-width:66ch}
.sec-p+.sec-p{margin-top:.8em}
.ed-sec.kind-text:first-of-type .sec-p:first-of-type::first-letter{float:left;font-family:var(--font-display);font-size:3.4em;line-height:.85;padding:.05em .1em 0 0;color:var(--accent-text)}
.sec-list{margin-top:.8em;display:grid;gap:.5em;padding-left:1.4em}
ul.sec-list{list-style:square}
ol.sec-list{list-style:decimal}
ol.sec-list li::marker{font-family:var(--font-display);color:var(--accent-text)}
.faq{border-top:var(--bw) solid var(--line);padding:.2em 0}
.faq summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:var(--strong-weight)}
.faq p{padding:0 0 .8em;color:var(--muted)}
.faq-plain{padding:.5em 0;border-top:var(--bw) solid var(--line)}
.ed-sec.kind-cta,.ed-hero.kind-cta{margin:calc(var(--sp)*1.4) 0;padding:calc(var(--sp)*1.4);background:var(--surface);border:calc(var(--bw)*2) solid var(--ink);border-radius:var(--radius)}
.sec-inline{margin-top:.6em}.sec-inline .pa--inline{margin:0}
.sec-status:empty{display:none}
.rsvp-done{margin-top:.6em;font-weight:var(--strong-weight);color:var(--accent-text)}
`;
  return { body, css };
}

export function stack(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const targets = actionTargets(ctx);
  const dockTarget = c.sections.find((s) => targets.has(s.id))!;
  const n = c.sections.length;
  const hero = heroOf(ctx);
  const cards = c.sections
    .map((s, i) => {
      const isHero = hero?.id === s.id;
      return `<section class="st-card kind-${s.kind} rise" data-cid="${esc(componentId("section", s.id))}" id="s-${esc(s.id)}">
<p class="st-idx" aria-hidden="true"><span>${String(i + 1).padStart(2, "0")}</span> / ${String(n).padStart(2, "0")}</p>
${isHero ? `<h1 class="st-h st-h--hero display" data-cid="${esc(componentId("heading", s.id))}">${esc(s.heading)}</h1>` : `<h2 class="st-h display" data-cid="${esc(componentId("heading", s.id))}">${esc(s.heading)}</h2>`}
${paragraphs(s.body, "st-p")}${s.kind === "faq" ? faqItems(s.items) : listItems(s.items, s.kind === "list")}
${i === 0 ? heroArt(ctx, "st-art", ctx.spec.id) : ""}
</section>`;
    })
    .join("");
  const t = dockTarget;
  const dock = `<aside ${rowAttrs(ctx, t.id, "st-dock")} aria-label="${esc(t.heading)}">
<div class="st-dock-copy"><p class="st-dock-h">${esc(t.heading)}${slot(ctx, "inline", t.id, t.heading)}</p>${note(ctx, t.id)}${rsvpDone(ctx)}</div>
${slot(ctx, "row-end", t.id, t.heading)}${slot(ctx, "card-footer", t.id, t.heading, (b) => `<div class="pa-foot">${b}</div>`)}
</aside>`;
  const body = `<div class="st">
<header class="st-top">${sampleNote(ctx)}${hero ? `<p class="st-site display">${esc(ctx.spec.title)}</p>` : `<h1 class="st-site display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>`}${ctx.spec.tagline ? `<p class="st-tag">${esc(ctx.spec.tagline)}</p>` : ""}</header>
${storageNote(ctx)}
<main class="st-deck">${cards}</main>
${dock}
</div>`;
  const css = `
.st{padding:calc(var(--sp)*1) clamp(10px,3vw,32px) 0}
.st-top{display:flex;flex-wrap:wrap;gap:.4em 1.2em;align-items:baseline;padding:calc(var(--sp)*.6) 0 calc(var(--sp)*1)}
.st-site{font-size:var(--fs-2)}
.st-tag{color:var(--muted)}
.st-deck{display:grid;gap:clamp(8px,1.5vw,14px);max-width:1100px;margin:0 auto}
.st-card{position:relative;padding:calc(var(--sp)*1.6) clamp(16px,5vw,56px);border-radius:calc(var(--radius) * 1.5);background:var(--surface);border:var(--bw) solid var(--line);overflow:hidden}
.st-card:nth-child(even){background:var(--bg)}
.st-card.kind-hero,.st-card.kind-cta{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.st-card.kind-hero .st-idx,.st-card.kind-cta .st-idx,.st-card.kind-hero .st-p,.st-card.kind-cta .st-p{color:var(--accent-ink)}
.st-idx{font-variant-numeric:tabular-nums;font-size:var(--fs-s);letter-spacing:.14em;color:var(--muted);margin-bottom:calc(var(--sp)*.8)}
.st-idx span{font-family:var(--font-display);font-size:var(--fs-3);letter-spacing:0;vertical-align:middle}
.st-h{font-size:var(--fs-3);line-height:1.05;max-width:22ch;margin-bottom:.4em}
.st-h--hero{font-size:clamp(var(--fs-4),10vw,var(--fs-7));max-width:14ch}
.st-p{font-size:var(--fs-1);line-height:1.5;max-width:56ch;color:var(--muted)}
.st-p+.st-p{margin-top:.7em}
.st-card .sec-list{margin-top:.8em;display:grid;gap:.45em;padding-left:1.3em;font-size:var(--fs-1)}
ul.sec-list{list-style:square}ol.sec-list{list-style:decimal}
.faq{border-top:var(--bw) solid var(--line);padding:.2em 0}
.faq summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:var(--strong-weight)}
.faq p{padding:0 0 .8em}
.faq-plain{padding:.5em 0;border-top:var(--bw) solid var(--line)}
.st-art{margin:calc(var(--sp)*1.2) 0 0}.st-art img{width:100%;height:auto;max-height:340px;object-fit:cover;border-radius:var(--radius)}
.st-dock{position:sticky;bottom:0;z-index:6;display:flex;flex-wrap:wrap;align-items:center;gap:.6em 1em;max-width:1100px;margin:clamp(8px,1.5vw,14px) auto 0;padding:calc(var(--sp)*.6) clamp(14px,3vw,28px);background:var(--ink);color:var(--bg);border-radius:calc(var(--radius) * 1.5) calc(var(--radius) * 1.5) 0 0;box-shadow:0 -10px 30px -12px rgba(0,0,0,.4)}
.st-dock-copy{flex:1;min-width:12rem}
.st-dock-h{font-weight:var(--strong-weight);font-size:var(--fs-1)}
.st-dock .pa{--accent-text:var(--bg);border-color:var(--bg);color:var(--bg)}
.st-dock .pa[aria-pressed=true]{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
.st-dock .pa-note,.st-dock .rsvp-done{color:var(--bg)}
.st-dock .pa-foot{flex-basis:100%;border-top-color:color-mix(in srgb,var(--bg) 30%,transparent)}
.rsvp-done{font-size:var(--fs-s);font-weight:var(--strong-weight)}
`;
  return { body, css };
}

export function split(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const targets = actionTargets(ctx);
  const hero = heroOf(ctx);
  const rest = hero ? c.sections.slice(1) : c.sections;
  const toc = rest.map((s) => `<li><a href="#s-${esc(s.id)}" data-cid="${esc(componentId("nav", s.id))}">${esc(s.heading)}</a></li>`).join("");
  const heroTarget = hero && targets.has(hero.id);
  const side = `<aside class="sp-side">
<div class="sp-side-in${heroTarget ? "" : ""}" ${hero ? (heroTarget ? rowAttrs(ctx, hero.id, "sp-hero") : `data-cid="${esc(componentId("section", hero.id))}"`) : ""}>
${sampleNote(ctx)}
${hero ? `<p class="sp-site">${esc(ctx.spec.title)}</p><h1 class="sp-title display" data-cid="${esc(componentId("heading", hero.id))}">${esc(hero.heading)}</h1>${paragraphs(hero.body, "sp-lede")}` : `<h1 class="sp-title display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>`}
${ctx.spec.tagline ? `<p class="sp-tag">${esc(ctx.spec.tagline)}</p>` : ""}
${hero && heroTarget ? `${slot(ctx, "inline", hero.id, hero.heading)}${slot(ctx, "row-end", hero.id, hero.heading)}${slot(ctx, "card-footer", hero.id, hero.heading, (b) => `<div class="pa-foot">${b}</div>`)}${note(ctx, hero.id)}${rsvpDone(ctx)}` : ""}
</div>
${toc ? `<nav class="sp-toc" aria-label="On this page"><ol>${toc}</ol></nav>` : ""}
${heroArt(ctx, "sp-art", ctx.spec.id)}
</aside>`;
  const secs = rest
    .map((s, i) => `<section ${attrs(ctx, s, targets.has(s.id), "sp-sec")} id="s-${esc(s.id)}"><p class="sp-n" aria-hidden="true">${String(i + 1).padStart(2, "0")}</p><div class="sp-body">${sectionInner(ctx, s, targets.has(s.id), "h2", "sp-h", true)}</div></section>`)
    .join("");
  const body = `<div class="sp">${side}<main class="sp-main">${storageNote(ctx)}${secs}</main></div>`;
  const css = `
.sp{display:grid;min-height:100vh}
@media (min-width:900px){.sp{grid-template-columns:minmax(300px,5fr) 7fr}.sp-side{position:sticky;top:0;height:100vh;overflow:auto}}
.sp-side{display:flex;flex-direction:column;gap:calc(var(--sp)*1.2);padding:calc(var(--sp)*1.8) clamp(16px,4vw,48px);background:var(--surface);border-right:var(--bw) solid var(--line)}
.sp-site{font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.2em;font-weight:var(--strong-weight);margin-bottom:calc(var(--sp)*.8)}
.sp-title{font-size:clamp(var(--fs-4),8vw,var(--fs-6));line-height:.98}
.sp-lede{margin-top:.7em;font-size:var(--fs-1);line-height:1.45;color:var(--muted)}
.sp-tag{margin-top:.6em;font-style:italic}
.sp-hero .pa{margin:calc(var(--sp)*.8) 0 0}
.sp-toc ol{display:grid;border-top:var(--bw) solid var(--ink)}
.sp-toc a{display:flex;align-items:center;min-height:44px;border-bottom:var(--bw) solid var(--line);color:var(--ink);text-decoration:none;font-weight:var(--strong-weight)}
.sp-toc a:hover{color:var(--accent-text)}
.sp-art{margin:auto 0 0}.sp-art img{width:100%;height:auto;border-radius:var(--radius)}
.sp-main{padding:calc(var(--sp)*1) clamp(16px,5vw,72px) calc(var(--sp)*3)}
.sp-sec{display:grid;grid-template-columns:auto 1fr;gap:calc(var(--sp)*1);padding:calc(var(--sp)*1.6) 0;border-bottom:var(--bw) solid var(--line);scroll-margin-top:12px}
.sp-n{font-family:var(--font-display);font-size:var(--fs-3);color:var(--accent-text);line-height:1;min-width:2ch}
.sp-body{min-width:0;max-width:40rem}
.sp-h{font-size:var(--fs-3);line-height:1.05;margin-bottom:.45em}
.sec-head{display:flex;gap:.8em;align-items:flex-start;justify-content:space-between}
.sec-head>:first-child{flex:1;min-width:0}
.sec-p{line-height:1.65;max-width:62ch}.sec-p+.sec-p{margin-top:.8em}
.sec-list{margin-top:.8em;display:grid;gap:.5em;padding-left:1.4em}
ul.sec-list{list-style:square}ol.sec-list{list-style:decimal}
.faq{border-top:var(--bw) solid var(--line);padding:.2em 0}
.faq summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:var(--strong-weight)}
.faq p{padding:0 0 .8em;color:var(--muted)}
.faq-plain{padding:.5em 0;border-top:var(--bw) solid var(--line)}
.sp-sec.kind-cta .sp-body{padding:calc(var(--sp)*1.2);background:var(--accent);color:var(--accent-ink);border-radius:var(--radius)}
.sp-sec.kind-cta .pa{border-color:var(--accent-ink);color:var(--accent-ink)}
.sp-sec.kind-cta .pa[aria-pressed=true]{background:var(--accent-ink);color:var(--accent)}
.sp-sec.kind-cta .pa-note,.sp-sec.kind-cta .rsvp-done{color:var(--accent-ink)}
.sec-inline{margin-top:.6em}.sec-inline .pa--inline{margin:0}
.sec-status:empty{display:none}
.rsvp-done{margin-top:.6em;font-weight:var(--strong-weight);color:var(--accent-text)}
`;
  return { body, css };
}
