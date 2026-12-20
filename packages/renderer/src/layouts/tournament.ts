import { componentId, type Fixture, type TournamentContent } from "@intentos/contracts";
import { esc } from "../escape";
import { heroArt, note, present, rowAttrs, sampleNote, slot, slug, storageNote, type Ctx, type LayoutOutput } from "../shared";

const content = (ctx: Ctx) => ctx.spec.content as TournamentContent;
const matchName = (f: Fixture) => `${f.a} vs ${f.b}`;
const pad = (n: number) => String(n).padStart(2, "0");

function facts(ctx: Ctx): { label: string; value: string }[] {
  const e = content(ctx).event;
  const out: { label: string; value: string }[] = [];
  if (e.dateText) out.push({ label: "When", value: e.dateText });
  if (e.venue) out.push({ label: "Where", value: e.venue });
  if (e.organiser) out.push({ label: "Organised by", value: e.organiser });
  return out;
}

function eventName(ctx: Ctx): string {
  const name = content(ctx).event.name;
  return name.trim().toLowerCase() === ctx.spec.title.trim().toLowerCase() ? "" : name;
}

function groupBy(fixtures: Fixture[], key: (f: Fixture) => string | null, fallback: string): { label: string; id: string; items: Fixture[] }[] {
  const groups = new Map<string, Fixture[]>();
  for (const f of fixtures) {
    const k = key(f)?.trim() || fallback;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  return [...groups.entries()].map(([label, items], i) => ({ label, id: slug(label, `group-${i + 1}`), items }));
}

const tally = (ctx: Ctx, cls: string) =>
  `<p class="${cls}"><span>Saved matches</span> <strong data-count>0</strong></p>`;

export function poster(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const words = ctx.spec.title.split(/\s+/).filter(Boolean);
  const title = words.map((w, i) => `<span class="w${i % 3}">${esc(w)}</span>`).join(" ");
  const items = c.fixtures
    .map((f, i) => {
      const meta = present(f.round, f.category, f.court);
      return `<li ${rowAttrs(ctx, f.id, "fx rise")}>
<span class="fx-num display" aria-hidden="true">${pad(i + 1)}</span>
<div class="fx-body">${f.time ? `<p class="fx-time display">${esc(f.time)}</p>` : ""}
<h3 class="fx-match display"><span>${esc(f.a)}</span> <span class="fx-vs">vs</span> <span>${esc(f.b)}</span>${slot(ctx, "inline", f.id, matchName(f))}</h3>
${meta.length ? `<p class="fx-meta">${meta.map((m) => `<span>${esc(m)}</span>`).join("")}</p>` : ""}<p class="fx-status"><span class="on-tag">Saved</span>${note(ctx, f.id)}</p></div>
${slot(ctx, "row-end", f.id, matchName(f))}${slot(ctx, "card-footer", f.id, matchName(f), (b) => `<div class="pa-foot">${b}</div>`)}
</li>`;
    })
    .join("");
  const f = facts(ctx);
  const body = `<div class="poster">
<header class="poster-head">
<div class="poster-copy">${sampleNote(ctx)}${eventName(ctx) ? `<p class="poster-kicker">${esc(eventName(ctx))}</p>` : ""}
<h1 class="poster-title display" data-cid="heading:title">${title}</h1>
${ctx.spec.tagline ? `<p class="poster-tag">${esc(ctx.spec.tagline)}</p>` : ""}
${f.length ? `<ul class="poster-facts">${f.map((x) => `<li><span>${esc(x.label)}</span> ${esc(x.value)}</li>`).join("")}</ul>` : ""}</div>
${heroArt(ctx, "poster-art", ctx.spec.id)}
</header>
<main class="poster-main" data-cid="section:fixtures">
<div class="poster-bar"><h2 class="display">Fixtures</h2><p>${c.fixtures.length} ${c.fixtures.length === 1 ? "match" : "matches"}</p>${tally(ctx, "poster-tally")}</div>
${storageNote(ctx)}
<ol class="poster-list">${items}</ol>
</main>
</div>`;
  const longestWord = Math.max(4, ...ctx.spec.title.split(/\s+/).map((w) => [...w].length));
  const css = `
.poster{overflow:hidden;--lw:${longestWord}}
.poster-head{position:relative;display:grid;gap:calc(var(--sp)*1.2);padding:calc(var(--sp)*2) clamp(16px,5vw,72px) calc(var(--sp)*2.5);border-bottom:calc(var(--bw)*6) solid var(--ink)}
.poster-copy{position:relative;z-index:1;max-width:100%}
.poster-kicker{font-weight:var(--strong-weight);text-transform:uppercase;letter-spacing:.16em;font-size:var(--fs-s);margin-bottom:calc(var(--sp)*.5)}
.poster-title{font-size:clamp(var(--fs-3),min(19vw,calc(140vw / var(--lw))),calc(var(--fs-7) * 1.7));line-height:.84;max-width:max(12ch,calc(var(--lw) * 1ch + 1ch))}
@media (min-width:900px){.poster-title{font-size:clamp(var(--fs-3),min(19vw,calc(84vw / var(--lw))),calc(var(--fs-7) * 1.7))}}
.poster-title .w1{color:var(--accent-text)}
.poster-title .w2{-webkit-text-stroke:max(1px,.025em) var(--ink);color:transparent}
.poster-tag{margin-top:calc(var(--sp)*.9);font-size:var(--fs-1);max-width:34ch;line-height:1.3}
.poster-facts{display:flex;flex-wrap:wrap;gap:.4em 1.6em;margin-top:calc(var(--sp)*.9);font-size:var(--fs-0)}
.poster-facts span{display:block;font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.14em;color:var(--muted)}
.poster-art{margin:0;justify-self:end;width:min(100%,560px)}
.poster-art img{width:100%;height:auto;transform:rotate(-7deg);border-radius:var(--radius)}
@media (min-width:900px){.poster-head{grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:end}.poster-art{margin-right:-4vw}}
.poster-main{padding:calc(var(--sp)*1.5) clamp(16px,5vw,72px) calc(var(--sp)*3)}
.poster-bar{display:flex;flex-wrap:wrap;align-items:baseline;gap:.4em 1.2em;margin-bottom:calc(var(--sp)*1.2)}
.poster-bar h2{font-size:var(--fs-3)}
.poster-bar p{color:var(--muted);font-weight:var(--strong-weight)}
.poster-tally{margin-left:auto;display:flex;gap:.5em;align-items:baseline}
.poster-tally strong{font-family:var(--font-display);font-size:var(--fs-2);color:var(--accent-text)}
.poster-list{display:grid;gap:0 clamp(16px,4vw,56px)}
@media (min-width:760px){.poster-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
.fx{position:relative;display:flex;gap:calc(var(--sp)*.8);align-items:flex-start;padding:calc(var(--sp)*1.1) 0;border-top:calc(var(--bw)*3) solid var(--ink)}
.fx.has-pa-card-footer{flex-wrap:wrap}.fx.has-pa-card-footer .pa-foot{flex-basis:100%}
.fx-num{font-size:var(--fs-3);color:transparent;-webkit-text-stroke:max(1px,.03em) var(--muted);min-width:1.6em}
.fx-body{flex:1;min-width:0}
.fx-time{font-size:var(--fs-4);color:var(--accent-text);line-height:.95}
.fx-match{font-size:var(--fs-2);line-height:1.02;margin-top:.15em}
.fx-vs{font-family:var(--font-body);font-size:var(--fs-s);text-transform:lowercase;color:var(--muted);vertical-align:middle;letter-spacing:.1em}
.fx-meta{display:flex;flex-wrap:wrap;gap:.2em .9em;margin-top:calc(var(--sp)*.5);font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.12em;color:var(--muted)}
.fx-status{display:flex;gap:.6em;margin-top:.4em}
.fx-status:not(:has(*:not(:empty))){margin:0}
.fx.is-on{border-top-color:var(--accent)}
`;
  return { body, css };
}

export function newspaper(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const hasTime = c.fixtures.some((f) => f.time);
  const hasCourt = c.fixtures.some((f) => f.court);
  const rowEnd = ctx.spec.primaryAction.placement === "row-end";
  const lead = c.fixtures[0]!;
  const f = facts(ctx);
  const rounds = groupBy(c.fixtures, (x) => x.round, "Matches");
  const sections = rounds
    .map((g) => {
      const rows = g.items
        .map(
          (x) => `<tr ${rowAttrs(ctx, x.id, "sched-row")}>
${hasTime ? `<td class="c-time">${esc(x.time ?? "")}</td>` : ""}
<td class="c-match"><span class="who"><b>${esc(x.a)}</b> <i>v</i> <b>${esc(x.b)}</b></span>${slot(ctx, "inline", x.id, matchName(x))}${x.category ? `<span class="cat">${esc(x.category)}</span>` : ""}<span class="row-status"><span class="on-tag">Saved</span>${note(ctx, x.id)}</span>${slot(ctx, "card-footer", x.id, matchName(x), (b) => `<span class="pa-foot">${b}</span>`)}</td>
${hasCourt ? `<td class="c-court">${esc(x.court ?? "")}</td>` : ""}
${rowEnd ? `<td class="c-act">${slot(ctx, "row-end", x.id, matchName(x))}</td>` : ""}
</tr>`,
        )
        .join("");
      return `<section class="round" data-cid="${esc(componentId("section", `round-${g.id}`))}" aria-labelledby="r-${esc(g.id)}">
<h2 id="r-${esc(g.id)}" class="round-head display">${esc(g.label)}</h2>
<table class="sched"><caption class="vh">${esc(g.label)} schedule</caption>
<thead><tr>${hasTime ? `<th scope="col">Time</th>` : ""}<th scope="col">Match</th>${hasCourt ? `<th scope="col">Court</th>` : ""}${rowEnd ? `<th scope="col"><span class="vh">${esc(ctx.spec.primaryAction.label)}</span></th>` : ""}</tr></thead>
<tbody>${rows}</tbody></table></section>`;
    })
    .join("");
  const leadDek = present(lead.category, lead.time, lead.court).map(esc).join(", ");
  const body = `<div class="paper">
<header class="mast">
${sampleNote(ctx)}
<div class="mast-top">${f.length ? f.map((x) => `<span>${esc(x.value)}</span>`).join("") : `<span>Match schedule</span>`}</div>
<h1 class="nameplate display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>
${ctx.spec.tagline ? `<p class="mast-sub">${esc(ctx.spec.tagline)}</p>` : ""}
<div class="mast-bottom">${eventName(ctx) ? `<span>${esc(eventName(ctx))}</span>` : ""}<span>${c.fixtures.length} fixtures in ${rounds.length} ${rounds.length === 1 ? "section" : "sections"}</span><span class="paper-tally">Saved matches: <strong data-count>0</strong></span></div>
</header>
<main class="paper-main">
<article class="lead" data-cid="section:lead">
<div class="lead-copy">${lead.round ? `<p class="kicker">${esc(lead.round)}</p>` : ""}
<h2 class="lead-head display">${esc(lead.a)} <span>v</span> ${esc(lead.b)}</h2>
${leadDek ? `<p class="lead-dek">${leadDek}</p>` : ""}</div>
${heroArt(ctx, "lead-art", ctx.spec.id)}
</article>
${storageNote(ctx)}
<div class="cols">${sections}</div>
</main>
</div>`;
  const css = `
.paper{max-width:1240px;margin:0 auto;padding:calc(var(--sp)*1.2) clamp(14px,4vw,48px) calc(var(--sp)*3)}
.mast{text-align:center;border-bottom:calc(var(--bw)*4) double var(--ink);padding-bottom:calc(var(--sp)*.6)}
.mast .io-sample{margin-inline:auto}
.mast-top,.mast-bottom{display:flex;flex-wrap:wrap;justify-content:center;gap:.2em 1.4em;font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.14em;padding:.45em 0}
.mast-top{border-top:var(--bw) solid var(--ink);border-bottom:var(--bw) solid var(--ink)}
.mast-bottom{border-top:var(--bw) solid var(--ink);margin-top:calc(var(--sp)*.6)}
.nameplate{font-size:clamp(var(--fs-3),11vw,var(--fs-7));line-height:.95;margin:calc(var(--sp)*.5) 0 calc(var(--sp)*.3)}
.mast-sub{font-style:italic;font-size:var(--fs-1);max-width:46ch;margin:0 auto}
.paper-tally strong{color:var(--accent-text)}
.lead{display:grid;gap:calc(var(--sp)*1);padding:calc(var(--sp)*1.2) 0;border-bottom:var(--bw) solid var(--ink)}
@media (min-width:820px){.lead{grid-template-columns:1.2fr 1fr;align-items:center}}
.kicker{font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.16em;color:var(--accent-text);font-weight:var(--strong-weight)}
.lead-head{font-size:clamp(var(--fs-3),7vw,var(--fs-6));line-height:1;margin:.15em 0 .25em}
.lead-head span{font-style:italic;color:var(--muted)}
.lead-dek{font-size:var(--fs-1);color:var(--muted)}
.lead-art{margin:0}.lead-art img{width:100%;height:auto;filter:grayscale(.35)}
.cols{display:grid;gap:0;margin-top:calc(var(--sp)*1)}
@media (min-width:760px){.cols{grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}.round{padding:0 calc(var(--sp)*.9);border-left:var(--bw) solid var(--line)}.round:first-child{border-left:0;padding-left:0}}
.round{padding-top:calc(var(--sp)*.8);padding-bottom:calc(var(--sp)*.8)}
.round-head{font-size:var(--fs-2);border-bottom:calc(var(--bw)*2) solid var(--ink);padding-bottom:.2em;margin-bottom:.3em}
.sched{width:100%;border-collapse:collapse;font-size:var(--fs-0)}
.sched th{text-align:left;font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.12em;color:var(--muted);font-weight:var(--strong-weight);padding:.4em .4em .3em 0;border-bottom:var(--bw) solid var(--ink)}
.sched td{padding:calc(var(--sp)*.55) .5em calc(var(--sp)*.55) 0;border-bottom:var(--bw) solid var(--line);vertical-align:top}
.c-time{font-weight:var(--strong-weight);white-space:nowrap;font-variant-numeric:tabular-nums}
.c-court{white-space:nowrap;color:var(--muted)}
.c-act{text-align:right;width:1%}
.who i{color:var(--muted)}
.cat{display:block;font-size:var(--fs-s);color:var(--muted);font-style:italic}
.row-status{display:flex;gap:.5em;margin-top:.2em}.row-status:not(:has(*:not(:empty))){display:none}
.c-match .pa-foot{display:block}
.sched-row.is-on td{background:color-mix(in srgb,var(--accent) 12%,transparent)}
@media (max-width:540px){
.sched thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.sched,.sched tbody{display:block}
.sched-row{display:grid;grid-template-columns:auto 1fr auto;gap:.2em .7em;padding:calc(var(--sp)*.6) 0;border-bottom:var(--bw) solid var(--line)}
.sched-row td{display:block;border:0;padding:0}
.c-court{grid-column:2}
.c-act{grid-row:1;grid-column:3}
}
`;
  return { body, css };
}

export function scoreboard(ctx: Ctx): LayoutOutput {
  const c = content(ctx);
  const allNoCourt = c.fixtures.every((f) => !f.court);
  const lanes = groupBy(c.fixtures, (f) => f.court, allNoCourt ? "Matches" : "Other matches");
  const f = facts(ctx);
  const lanesHtml = lanes
    .map(
      (g) => `<section class="lane" data-cid="${esc(componentId("section", `court-${g.id}`))}" aria-labelledby="lane-${esc(g.id)}">
<header class="lane-head"><h2 id="lane-${esc(g.id)}" class="display">${esc(g.label)}</h2><span>${g.items.length} ${g.items.length === 1 ? "match" : "matches"}</span></header>
<ul class="lane-list">${g.items
        .map((x) => {
          const meta = present(x.round, x.category);
          return `<li ${rowAttrs(ctx, x.id, "slot rise")}>
<div class="slot-main">${x.time ? `<p class="slot-time display">${esc(x.time)}</p>` : ""}
<div class="slot-teams"><p class="team display">${esc(x.a)}</p><p class="team display">${esc(x.b)}</p></div>
${slot(ctx, "row-end", x.id, matchName(x))}</div>
<p class="slot-meta">${meta.map((m) => `<span>${esc(m)}</span>`).join("")}${slot(ctx, "inline", x.id, matchName(x))}<span class="on-tag">Saved</span>${note(ctx, x.id)}</p>
${slot(ctx, "card-footer", x.id, matchName(x), (b) => `<div class="pa-foot">${b}</div>`)}
</li>`;
        })
        .join("")}</ul></section>`,
    )
    .join("");
  const body = `<div class="board">
<header class="board-head">
${heroArt(ctx, "board-art", ctx.spec.id)}
<div class="board-id">${sampleNote(ctx)}<h1 class="display" data-cid="heading:title">${esc(ctx.spec.title)}</h1>${ctx.spec.tagline ? `<p class="board-tag">${esc(ctx.spec.tagline)}</p>` : ""}</div>
${f.length ? `<dl class="board-facts">${f.map((x) => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}</dd></div>`).join("")}</dl>` : ""}
<p class="board-tally"><span>Saved</span><strong class="display" data-count>0</strong></p>
</header>
${storageNote(ctx)}
<main class="board-grid">${lanesHtml}</main>
</div>`;
  const css = `
.board{min-height:100vh;padding:clamp(10px,2.5vw,28px)}
.board-head{position:relative;overflow:hidden;display:grid;gap:calc(var(--sp)*.8);align-items:end;padding:calc(var(--sp)*1.2);border:calc(var(--bw)*2) solid var(--line);border-radius:var(--radius);background:var(--surface)}
@media (min-width:800px){.board-head{grid-template-columns:1fr auto auto}}
.board-art{position:absolute;inset:0;margin:0;opacity:.22;pointer-events:none}
.board-art img{width:100%;height:100%;object-fit:cover}
.board-id,.board-facts,.board-tally{position:relative}
.board-id h1{font-size:clamp(var(--fs-3),8vw,var(--fs-6));line-height:.95}
.board-tag{margin-top:.4em;color:var(--muted);max-width:50ch}
.board-facts{display:flex;flex-wrap:wrap;gap:.3em 1.5em}
.board-facts dt{font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.14em;color:var(--muted)}
.board-facts dd{font-weight:var(--strong-weight)}
.board-tally{justify-self:start;width:fit-content;display:flex;flex-direction:column;align-items:flex-start;padding:.3em .9em;border:var(--bw) solid var(--line);border-radius:var(--radius);background:var(--bg)}
.board-tally span{font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.14em;color:var(--muted)}
.board-tally strong{font-size:var(--fs-4);color:var(--accent-text);font-variant-numeric:tabular-nums}
.board-grid{display:grid;gap:clamp(8px,1.5vw,16px);margin-top:clamp(8px,1.5vw,16px)}
@media (min-width:720px){.board-grid{grid-template-columns:repeat(auto-fit,minmax(340px,1fr))}}
.lane{border:var(--bw) solid var(--line);border-radius:var(--radius);background:var(--surface);overflow:hidden}
.lane-head{display:flex;justify-content:space-between;align-items:center;gap:1em;padding:calc(var(--sp)*.5) calc(var(--sp)*.9);background:var(--accent);color:var(--accent-ink)}
.lane-head h2{font-size:var(--fs-1)}
.lane-head span{font-size:var(--fs-s);font-weight:var(--strong-weight);text-transform:uppercase;letter-spacing:.12em}
.lane-list{display:grid;gap:2px;background:var(--line)}
.slot{background:var(--surface);padding:calc(var(--sp)*.8) calc(var(--sp)*.9)}
.slot-main{display:flex;gap:calc(var(--sp)*.8);align-items:center}
.slot-time{font-size:var(--fs-2);color:var(--accent-text);font-variant-numeric:tabular-nums;white-space:nowrap;padding:.25em .4em;background:var(--bg);border-radius:calc(var(--radius) * .6);line-height:1}
.slot-teams{flex:1;min-width:0;display:grid}
.team{font-size:var(--fs-1);line-height:1.15;padding:.18em 0}
.team+.team{border-top:var(--bw) dashed var(--line)}
.slot-meta{display:flex;flex-wrap:wrap;align-items:center;gap:.3em .9em;margin-top:calc(var(--sp)*.45);font-size:var(--fs-s);text-transform:uppercase;letter-spacing:.1em;color:var(--muted)}
.slot.is-on{box-shadow:inset 4px 0 0 var(--accent)}
`;
  return { body, css };
}
