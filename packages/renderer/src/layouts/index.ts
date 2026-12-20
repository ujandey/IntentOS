import type { Layout } from "@intentos/contracts";
import type { Ctx, LayoutOutput } from "../shared";
import { editorial, split, stack } from "./content";
import { lookbook, menu, shelf } from "./shop";
import { newspaper, poster, scoreboard } from "./tournament";

export const LAYOUT_RENDERERS: Record<Layout, (ctx: Ctx) => LayoutOutput> = { poster, newspaper, scoreboard, shelf, menu, lookbook, editorial, stack, split };

export interface LayoutInfo {
  domain: "tournament" | "shop" | "content";
  name: string;
  description: string;
  signature: string;
}

export const LAYOUT_INFO: Record<Layout, LayoutInfo> = {
  poster: { domain: "tournament", name: "Poster", description: "Oversized type poster: the title fills the screen and each match gets a big time and names.", signature: "header.poster-head > h1 + figure.court | main > ol.poster-list > li.fx" },
  newspaper: { domain: "tournament", name: "Newspaper", description: "Sports page with a nameplate, a lead match and schedule tables in columns by round.", signature: "header.mast > h1.nameplate | article.lead | section.round > table.sched > tr" },
  scoreboard: { domain: "tournament", name: "Scoreboard", description: "Stadium board with one panel per court and a time cell beside each pair of names.", signature: "header.board-head > dl | main.board-grid > section.lane(per court) > ul > li.slot" },
  shelf: { domain: "shop", name: "Shelf", description: "Product cards on a shelf grid with filter chips that stay at the top while you scroll.", signature: "header + div[role=group].chips(sticky) | main > ul.shelf-grid > li.card" },
  menu: { domain: "shop", name: "Menu", description: "Cafe menu with dotted price leaders, a side filter list and a live shortlist slip.", signature: "header | aside > group.menu-filters + section.slip > ol | main > ul.menu-list > li.dish" },
  lookbook: { domain: "shop", name: "Lookbook", description: "One large panel per item with alternating art, a numbered index and segmented filters.", signature: "header | nav.look-index > ol > a | group.look-filters | main > article.look-item" },
  editorial: { domain: "content", name: "Editorial", description: "Long-form article with a large headline, a drop cap and a boxed call to action.", signature: "article.ed-article > header.ed-hero + section.ed-sec" },
  stack: { domain: "content", name: "Stack", description: "Numbered full-width cards with the main action in a bar pinned to the bottom.", signature: "main.st-deck > section.st-card | aside.st-dock(sticky)" },
  split: { domain: "content", name: "Split", description: "Fixed left panel with the headline and a page index, and sections scrolling on the right.", signature: "aside.sp-side > h1 + nav.sp-toc | main.sp-main > section.sp-sec" },
};
