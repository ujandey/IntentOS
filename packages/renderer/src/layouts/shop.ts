import { componentId, type Item, type ShopContent } from "@intentos/contracts";
import { esc } from "../escape";
import { filterButtons, heroArt, itemArt, money, note, rowAttrs, sampleNote, slot, storageNote, type Ctx, type LayoutOutput } from "../shared";

const content = (ctx: Ctx) => ctx.spec.content as ShopContent;
const price = (ctx: Ctx, i: Item) => money(i.price, content(ctx).shop.currency);
const results = (ctx: Ctx, cls: string) => `<p class="${cls}" data-results aria-live="polite">Showing ${content(ctx).items.length} of ${content(ctx).items.length} items</p>`;
const empty = `<p class="io-empty" data-empty hidden>No items match this filter. Choose "All items" to see everything.</p>`;
const tags = (i: Item, cls: string) => (i.tags.length ? `<ul class="${cls}" aria-label="Tags">${i.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "");
const shopName = (ctx: Ctx) => {
  const n = content(ctx).shop.name;
  return n.trim().toLowerCase() === ctx.spec.title.trim().toLowerCase() ? "" : n;
};
const status = (ctx: Ctx, i: Item) => `<span class="on-tag">Shortlisted</span>${note(ctx, i.id)}`;

export function shelf(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const cards = c.items
    .map(
      (i) => `<li ${rowAttrs(ctx, i.id, "card rise")} data-item="${esc(i.id)}">
${itemArt(ctx, i.id) ? `<div class="card-art">${itemArt(ctx, i.id)}</div>` : ""}
<div class="card-body">
<div class="card-top"><h2 class="card-name display">${esc(i.name)}</h2>${slot(ctx, "row-end", i.id, i.name)}</div>
<p class="card-price">${esc(price(ctx, i))}${slot(ctx, "inline", i.id, i.name)}</p>
${i.blurb ? `<p class="card-blurb">${esc(i.blurb)}</p>` : ""}
${tags(i, "card-tags")}
<p class="card-status">${status(ctx, i)}</p>
${slot(ctx, "card-footer", i.id, i.name, (b) => `<div class="pa-foot">${b}</div>`)}
</div></li>`,
    )
    .join("");
  const fb = filterButtons(ctx, "chip");
  const body = `<div class="shelf">
<header class="shelf-head">
<div class="shelf-id">${sampleNote(ctx)}${shopName(ctx) ? `<p class="shelf-kicker">${esc(shopName(ctx))}</p>` : ""}<h1 class="display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>
${ctx.spec.tagline ? `<p class="shelf-tag">${esc(ctx.spec.tagline)}</p>` : ""}${c.shop.blurb ? `<p class="shelf-blurb">${esc(c.shop.blurb)}</p>` : ""}</div>
<p class="shelf-count"><span>Shortlist</span> <strong data-count>0</strong></p>
</header>
<div class="shelf-tools">${fb ? `<div class="chips" role="group" aria-label="Filter items" data-cid="nav:filters">${fb}</div>` : ""}${results(ctx, "shelf-results")}</div>
${storageNote(ctx)}
<main class="shelf-main"><ul class="shelf-grid">${cards}</ul>${empty}</main>
</div>`;
  const css = `
.shelf{max-width:1280px;margin:0 auto;padding:calc(var(--sp)*1.2) clamp(14px,4vw,56px) calc(var(--sp)*3)}
.shelf-head{display:flex;flex-wrap:wrap;gap:calc(var(--sp)*.8);align-items:flex-end;justify-content:space-between;padding-bottom:calc(var(--sp)*1)}
.shelf-kicker{text-transform:uppercase;letter-spacing:.16em;font-size:var(--fs-s);font-weight:var(--strong-weight);color:var(--accent-text)}
.shelf-head h1{font-size:clamp(var(--fs-3),9vw,var(--fs-6));line-height:1}
.shelf-tag{margin-top:.4em;font-size:var(--fs-1);max-width:40ch;line-height:1.3}
.shelf-blurb{margin-top:.3em;color:var(--muted);max-width:56ch}
.shelf-count{display:flex;align-items:center;gap:.6em;padding:.4em .5em .4em 1em;border:var(--bw) solid var(--line);border-radius:999px;background:var(--surface);font-weight:var(--strong-weight)}
.shelf-count strong{display:inline-grid;place-items:center;min-width:2em;height:2em;border-radius:999px;background:var(--accent);color:var(--accent-ink)}
.shelf-tools{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:.6em 1.2em;padding:calc(var(--sp)*.55) 0;background:var(--bg);border-top:var(--bw) solid var(--line);border-bottom:var(--bw) solid var(--line)}
.chips{display:flex;flex-wrap:wrap;gap:.5em}
.chip{min-height:44px;padding:0 1.1em;border:var(--bw) solid var(--line);border-radius:999px;background:var(--surface);cursor:pointer;font-weight:var(--strong-weight);font-size:var(--fs-s)}
.chip[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.shelf-results{color:var(--muted);font-size:var(--fs-s);margin-left:auto}
.shelf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:calc(var(--sp)*1.4) calc(var(--sp)*1);margin-top:calc(var(--sp)*1.2)}
.card{display:flex;flex-direction:column;background:var(--surface);border-radius:var(--radius);border-bottom:calc(var(--bw)*6) solid var(--ink);box-shadow:0 1px 0 var(--line),0 12px 24px -18px rgba(0,0,0,.35);overflow:hidden}
.card-art img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover}
.card-body{display:flex;flex-direction:column;gap:.35em;padding:calc(var(--sp)*.8);flex:1}
.card-top{display:flex;gap:.6em;align-items:flex-start}
.card-name{font-size:var(--fs-2);line-height:1.05;flex:1}
.card-price{font-size:var(--fs-1);font-weight:var(--strong-weight);color:var(--accent-text);font-variant-numeric:tabular-nums}
.card-blurb{color:var(--muted)}
.card-tags{display:flex;flex-wrap:wrap;gap:.35em}
.card-tags li{font-size:var(--fs-s);padding:.05em .6em;border:var(--bw) solid var(--line);border-radius:999px;color:var(--muted)}
.card-status{display:flex;gap:.5em}.card-status:not(:has(*:not(:empty))){display:none}
.card .pa-foot{margin-top:auto}
.card.is-on{border-bottom-color:var(--accent)}
.io-empty{margin-top:calc(var(--sp)*1.5);padding:calc(var(--sp)*1);border:var(--bw) dashed var(--line);border-radius:var(--radius);text-align:center;color:var(--muted)}
`;
  return { body, css };
}

export function menu(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const fb = filterButtons(ctx, "mf");
  const dishes = c.items
    .map(
      (i) => `<li ${rowAttrs(ctx, i.id, "dish")} data-item="${esc(i.id)}">
<div class="dish-line"><h2 class="dish-name display">${esc(i.name)}</h2><span class="leader" aria-hidden="true"></span>${i.price !== null ? `<span class="dish-price">${esc(price(ctx, i))}</span>` : ""}${slot(ctx, "row-end", i.id, i.name)}</div>
<p class="dish-blurb">${esc(i.blurb)}${slot(ctx, "inline", i.id, i.name)}</p>
${i.tags.length ? `<p class="dish-tags">${i.tags.map(esc).join(" / ")}</p>` : ""}
<p class="dish-status">${status(ctx, i)}</p>
${slot(ctx, "card-footer", i.id, i.name, (b) => `<div class="pa-foot">${b}</div>`)}
</li>`,
    )
    .join("");
  const body = `<div class="menu">
<header class="menu-head">
${heroArt(ctx, "menu-band", ctx.spec.id)}
${sampleNote(ctx)}
${shopName(ctx) ? `<p class="menu-kicker">${esc(shopName(ctx))}</p>` : ""}
<h1 class="display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>
${ctx.spec.tagline ? `<p class="menu-tag">${esc(ctx.spec.tagline)}</p>` : ""}
${c.shop.blurb ? `<p class="menu-blurb">${esc(c.shop.blurb)}</p>` : ""}
</header>
<div class="menu-wrap">
<aside class="menu-side">
${fb ? `<div class="menu-filters" role="group" aria-label="Filter items" data-cid="nav:filters"><p class="side-h">Show</p>${fb}</div>` : ""}
<section class="slip" aria-labelledby="slip-h" data-cid="section:shortlist">
<h2 id="slip-h" class="side-h">Your shortlist (<span data-count>0</span>)</h2>
<ol class="slip-list" data-shortlist-list></ol>
<p class="slip-empty" data-shortlist-empty>Nothing shortlisted yet.</p>
</section>
</aside>
<main class="menu-main">${results(ctx, "menu-results")}${storageNote(ctx)}<ul class="menu-list">${dishes}</ul>${empty}</main>
</div>
</div>`;
  const css = `
.menu{max-width:1080px;margin:0 auto;padding:calc(var(--sp)*1.5) clamp(14px,5vw,56px) calc(var(--sp)*3)}
.menu-head{text-align:center;padding-bottom:calc(var(--sp)*1.4);border-bottom:calc(var(--bw)*2) solid var(--ink)}
.menu-head .io-sample{margin-inline:auto}
.menu-band{margin:0 auto calc(var(--sp)*1);max-width:520px;height:72px;overflow:hidden;border-radius:999px}
.menu-band img{width:100%;height:100%;object-fit:cover}
.menu-kicker{text-transform:uppercase;letter-spacing:.24em;font-size:var(--fs-s);font-weight:var(--strong-weight)}
.menu-head h1{font-size:clamp(var(--fs-4),12vw,var(--fs-7));line-height:.95;margin:.1em 0 .15em}
.menu-tag{font-size:var(--fs-1);font-style:italic}
.menu-blurb{color:var(--muted);margin-top:.3em}
.menu-wrap{display:grid;gap:calc(var(--sp)*1.4);margin-top:calc(var(--sp)*1.4)}
@media (min-width:820px){.menu-wrap{grid-template-columns:240px 1fr}.menu-side{position:sticky;top:calc(var(--sp));align-self:start}}
.side-h{font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.18em;color:var(--muted);font-weight:var(--strong-weight);margin-bottom:.5em}
.menu-filters{display:flex;flex-direction:column;align-items:stretch;gap:.2em;margin-bottom:calc(var(--sp)*1.2)}
@media (max-width:819px){.menu-filters{flex-direction:row;flex-wrap:wrap}.menu-filters .side-h{flex-basis:100%}}
.mf{display:flex;align-items:center;gap:.7em;min-height:44px;padding:0 .6em;border:0;border-radius:var(--radius);background:transparent;cursor:pointer;text-align:left;font-weight:var(--strong-weight)}
.mf::before{content:"";width:.9em;height:.9em;border-radius:50%;border:var(--bw) solid var(--ink);flex:none}
.mf[aria-pressed=true]{background:var(--surface)}
.mf[aria-pressed=true]::before{background:var(--accent);border-color:var(--accent);box-shadow:inset 0 0 0 3px var(--surface)}
.slip{padding:calc(var(--sp)*.8);background:var(--surface);border-radius:var(--radius);border:var(--bw) dashed var(--line)}
.slip-list{list-style:decimal;padding-left:1.3em;display:grid;gap:.2em}
.slip-empty{color:var(--muted);font-size:var(--fs-s)}
.menu-results{color:var(--muted);font-size:var(--fs-s);margin-bottom:.6em}
.menu-list{display:grid}
.dish{padding:calc(var(--sp)*.9) 0;border-bottom:var(--bw) solid var(--line)}
.dish-line{display:flex;align-items:baseline;gap:.6em}
.dish-name{font-size:var(--fs-2);line-height:1.1;min-width:0}
.leader{flex:1;min-width:1.5em;border-bottom:calc(var(--bw)*2) dotted var(--muted);transform:translateY(-.3em)}
.dish-price{font-size:var(--fs-1);font-weight:var(--strong-weight);font-variant-numeric:tabular-nums}
.dish-line .pa{align-self:center}
.dish-blurb{margin-top:.25em;color:var(--muted);font-style:italic;max-width:60ch}
.dish-tags{margin-top:.3em;font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.14em;color:var(--accent-text);font-weight:var(--strong-weight)}
.dish-status{display:flex;gap:.5em;margin-top:.3em}.dish-status:not(:has(*:not(:empty))){display:none}
.dish.is-on .dish-name{color:var(--accent-text)}
`;
  return { body, css };
}

export function lookbook(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const fb = filterButtons(ctx, "lf");
  const looks = c.items
    .map(
      (i, n) => `<article ${rowAttrs(ctx, i.id, "look-item")} data-item="${esc(i.id)}" id="item-${esc(i.id)}" aria-labelledby="h-${esc(i.id)}">
${ctx.spec.tokens.imagery !== "none" ? `<figure class="look-art">${itemArt(ctx, `${i.id}-look`, 600, 720)}</figure>` : ""}
<div class="look-copy">
<p class="look-no display" aria-hidden="true">${String(n + 1).padStart(2, "0")}</p>
<h2 id="h-${esc(i.id)}" class="look-name display">${esc(i.name)}</h2>
${i.price !== null ? `<p class="look-price">${esc(price(ctx, i))}${slot(ctx, "inline", i.id, i.name)}</p>` : slot(ctx, "inline", i.id, i.name)}
${i.blurb ? `<p class="look-blurb">${esc(i.blurb)}</p>` : ""}
${tags(i, "look-tags")}
<div class="look-act">${slot(ctx, "row-end", i.id, i.name)}<span class="look-status">${status(ctx, i)}</span></div>
${slot(ctx, "card-footer", i.id, i.name, (b) => `<div class="pa-foot">${b}</div>`)}
</div></article>`,
    )
    .join("");
  const index = c.items.map((i) => `<li data-item="${esc(i.id)}"><a href="#item-${esc(i.id)}" data-cid="${esc(componentId("nav", i.id))}">${esc(i.name)}</a></li>`).join("");
  const body = `<div class="look">
<header class="look-head">
<div>${sampleNote(ctx)}${shopName(ctx) ? `<p class="look-kicker">${esc(shopName(ctx))}</p>` : ""}<h1 class="display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>
${ctx.spec.tagline ? `<p class="look-tag">${esc(ctx.spec.tagline)}</p>` : ""}</div>
<p class="look-count">Shortlist <strong data-count>0</strong></p>
</header>
<nav class="look-index" aria-label="Items in this collection"><ol>${index}</ol></nav>
${fb ? `<div class="look-filters" role="group" aria-label="Filter items" data-cid="nav:filters">${fb}</div>` : ""}
${results(ctx, "look-results")}
${storageNote(ctx)}
<main class="look-main">${looks}${empty}</main>
${c.shop.blurb ? `<footer class="look-foot"><p>${esc(c.shop.blurb)}</p></footer>` : ""}
</div>`;
  const css = `
.look-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:1em;padding:calc(var(--sp)*1.5) clamp(14px,5vw,64px) calc(var(--sp)*.8)}
.look-kicker{text-transform:uppercase;letter-spacing:.2em;font-size:var(--fs-s);font-weight:var(--strong-weight);color:var(--accent-text)}
.look-head h1{font-size:clamp(var(--fs-4),13vw,calc(var(--fs-7) * 1.2));line-height:.9}
.look-tag{margin-top:.5em;font-size:var(--fs-1);max-width:36ch}
.look-count{font-weight:var(--strong-weight);text-transform:uppercase;letter-spacing:.12em;font-size:var(--fs-s)}
.look-count strong{font-size:var(--fs-3);font-family:var(--font-display);color:var(--accent-text);margin-left:.2em;vertical-align:middle}
.look-index{padding:0 clamp(14px,5vw,64px);border-top:var(--bw) solid var(--ink);border-bottom:var(--bw) solid var(--ink);overflow-x:auto}
.look-index ol{display:flex;gap:0;counter-reset:n}
.look-index li{counter-increment:n;flex:none}
.look-index a{display:flex;align-items:center;gap:.5em;min-height:44px;padding:0 1em 0 0;margin-right:.6em;color:var(--ink);text-decoration:none;font-weight:var(--strong-weight);font-size:var(--fs-s);white-space:nowrap}
.look-index a::before{content:counter(n,decimal-leading-zero);color:var(--muted);font-variant-numeric:tabular-nums}
.look-index a:hover{text-decoration:underline}
.look-filters{display:flex;flex-wrap:wrap;gap:0;margin:calc(var(--sp)*.8) clamp(14px,5vw,64px) 0;border:var(--bw) solid var(--ink);border-radius:var(--radius);width:fit-content;max-width:calc(100% - 28px);overflow:hidden}
.lf{min-height:44px;padding:0 1.1em;border:0;border-right:var(--bw) solid var(--ink);background:transparent;cursor:pointer;font-weight:var(--strong-weight);font-size:var(--fs-s)}
.lf:last-child{border-right:0}
.lf[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.look-results{padding:.5em clamp(14px,5vw,64px) 0;color:var(--muted);font-size:var(--fs-s)}
.look-main{display:grid;gap:0;padding-bottom:calc(var(--sp)*2)}
.look-item{display:grid;align-items:center;gap:calc(var(--sp)*1.2);padding:calc(var(--sp)*2) clamp(14px,5vw,64px);border-bottom:var(--bw) solid var(--line);scroll-margin-top:12px}
@media (min-width:760px){.look-item{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.look-item:nth-child(even) .look-art{order:2}}
.look-art{margin:0;border-radius:var(--radius);overflow:hidden}
.look-art img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover}
@media (min-width:760px){.look-art img{aspect-ratio:5/6;max-height:78vh}}
.look-copy{display:grid;gap:.5em;justify-items:start;max-width:34rem}
.look-no{font-size:var(--fs-5);color:var(--accent-text);line-height:.9}
.look-name{font-size:clamp(var(--fs-3),8vw,var(--fs-5));line-height:1}
.look-price{font-size:var(--fs-2);font-variant-numeric:tabular-nums}
.look-blurb{font-size:var(--fs-1);color:var(--muted);line-height:1.4}
.look-tags{display:flex;flex-wrap:wrap;gap:.5em 1em;text-transform:uppercase;letter-spacing:.14em;font-size:var(--fs-s);font-weight:var(--strong-weight)}
.look-act{display:flex;align-items:center;gap:.8em;width:100%}
.look-act:not(:has(*:not(:empty))){display:none}
.look-status{display:flex;gap:.5em}
.look-item .pa-foot{width:100%}
.look-item.is-on .look-name{text-decoration:underline;text-decoration-color:var(--accent);text-decoration-thickness:.08em;text-underline-offset:.12em}
.look-foot{padding:calc(var(--sp)*1.5) clamp(14px,5vw,64px);color:var(--muted)}
.look .io-empty{margin:calc(var(--sp)*1.5) clamp(14px,5vw,64px)}
`;
  return { body, css };
}
