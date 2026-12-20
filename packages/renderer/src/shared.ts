import { componentId, type PrimaryAction, type SiteSpec } from "@intentos/contracts";
import { patternArt } from "./art";
import type { ResolvedPalette } from "./color";
import { esc, svgDataUri } from "./escape";
import { iconSvg } from "./icons";

export interface Ctx {
  spec: SiteSpec;
  pal: ResolvedPalette;
  court: { uri: string; source: "supplied" | "procedural" } | null;
  mode: "preview" | "export" | "playtest";
}

export interface LayoutOutput {
  body: string;
  css: string;
}

export const present = (...xs: (string | null | undefined)[]): string[] => xs.filter((x): x is string => typeof x === "string" && x.trim().length > 0);

export function slug(text: string, fallback: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return /^[a-z0-9]/.test(s) ? s : fallback;
}

export function primaryButton(ctx: Ctx, targetId: string, context: string): string {
  const pa = ctx.spec.primaryAction;
  const cid = componentId("action", pa.id, targetId);
  const name = context ? `${pa.label}: ${context}` : pa.label;
  const label = pa.showLabel ? `<span class="pa-label">${esc(pa.label)}</span>` : "";
  return `<button type="button" class="pa pa--${pa.placement}${pa.showLabel ? "" : " pa--icon-only"}" data-act="primary" data-target="${esc(targetId)}" data-cid="${esc(cid)}" aria-pressed="false" aria-label="${esc(name)}">${iconSvg(pa.icon)}${label}</button>`;
}

export function slot(ctx: Ctx, placement: PrimaryAction["placement"], targetId: string, context: string, wrap?: (html: string) => string): string {
  if (ctx.spec.primaryAction.placement !== placement) return "";
  const html = primaryButton(ctx, targetId, context);
  return wrap ? wrap(html) : html;
}

export function note(ctx: Ctx, targetId: string): string {
  return ctx.spec.primaryAction.feedback === "inline" ? `<span class="pa-note" data-note="${esc(targetId)}" aria-hidden="true"></span>` : "";
}

export function rowAttrs(ctx: Ctx, targetId: string, extraClass = ""): string {
  return `class="${extraClass} has-pa-${ctx.spec.primaryAction.placement}" data-row="${esc(targetId)}" data-cid="${esc(componentId("row", targetId))}"`;
}

export function sampleNote(ctx: Ctx): string {
  if (!ctx.spec.content.sample) return "";
  return `<p class="io-sample" role="note"><strong>Sample data.</strong> These entries are examples. Replace them with your own.</p>`;
}

export function storageNote(ctx: Ctx): string {
  return ctx.mode === "export" ? `<p class="io-storage" data-storage-note hidden>This browser is blocking storage, so your choices will be lost when you close the page.</p>` : "";
}

export function itemArt(ctx: Ctx, seed: string, w = 400, h = 300): string {
  const imagery = ctx.spec.tokens.imagery;
  if (imagery === "none") return "";
  return `<img class="art" src="${svgDataUri(patternArt(seed, ctx.pal, imagery === "court" ? "court" : "pattern", w, h))}" alt="" width="${w}" height="${h}" decoding="async">`;
}

export function heroArt(ctx: Ctx, cls: string, seed: string): string {
  const imagery = ctx.spec.tokens.imagery;
  if (imagery === "none") return "";
  if (imagery === "court" && ctx.court) {
    return `<figure class="${cls}" data-court-source="${ctx.court.source}"><img src="${ctx.court.uri}" alt="Badminton court diagram" width="1460" height="726"></figure>`;
  }
  return `<figure class="${cls}" aria-hidden="true">${itemArt(ctx, seed, 800, 500)}</figure>`;
}

export function money(amount: number | null, currency: "INR" | "USD" | "EUR"): string {
  if (amount === null) return "";
  const sym = currency === "INR" ? "₹" : currency === "USD" ? "$" : "€";
  const n = Number.isInteger(amount) ? amount.toLocaleString("en-IN") : amount.toFixed(2);
  return `${sym}${n}`;
}

export function filterButtons(ctx: Ctx, cls: string): string {
  if (ctx.spec.content.kind !== "shop" || ctx.spec.content.filters.length === 0) return "";
  const all = `<button type="button" class="${cls}" data-act="filter" data-filter="" data-cid="${componentId("filter", "all")}" aria-pressed="true">All items</button>`;
  const rest = ctx.spec.content.filters
    .map((f) => `<button type="button" class="${cls}" data-act="filter" data-filter="${esc(f.id)}" data-cid="${esc(componentId("filter", f.id))}" aria-pressed="false">${esc(f.label)}</button>`)
    .join("");
  return all + rest;
}

export function paragraphs(body: string | null, cls = ""): string {
  if (!body) return "";
  return body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p${cls ? ` class="${cls}"` : ""}>${esc(p)}</p>`)
    .join("");
}
