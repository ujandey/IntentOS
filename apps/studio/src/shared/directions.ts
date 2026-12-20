import { catalogue } from "./catalogue";
import { decisions } from "../../../../shared/advisor";
import {
  LAYOUTS,
  SCHEMA_VERSION,
  parseSiteSpec,
  supportedActions,
  type Brief,
  type Content,
  type Direction,
  type Goal,
  type Layout,
  type PrimaryAction,
  type SiteSpec,
  type Tokens,
  type TypePair,
} from "@intentos/contracts";
import { allowedPalettes, bannedFamilies, PALETTES, type NamedPalette } from "./palettes";

export interface Candidate {
  direction: Direction;
  spec: SiteSpec;
}

export interface BuildFacts {
  sport: string | null;
  maxPrice: number | null;
  sections: string[];
}

interface LayoutRecipe {
  name: string;
  typePair: TypePair;
  typeScale: number;
  baseSizePx: number;
  density: number;
  radiusPx: number;
  motion: Tokens["motion"];
  imagery: Tokens["imagery"];
  light: string[];
  dark: string[];
  placement: PrimaryAction["placement"];
  rationale: string;
}

const RECIPES: Record<Layout, LayoutRecipe> = {
  poster: { name: "Fixture poster", typePair: "grotesk-display", typeScale: 1.5, baseSizePx: 17, density: 0.35, radiusPx: 0, motion: "lively", imagery: "court", light: ["poster-paper", "masala", "mono"], dark: ["violet-night", "night-ink", "floodlight"], placement: "card-footer", rationale: "Oversized names and times turn the next match into a poster you can read from across the hall." },
  newspaper: { name: "Sports section", typePair: "serif-news", typeScale: 1.25, baseSizePx: 16, density: 0.7, radiusPx: 2, motion: "none", imagery: "none", light: ["newsprint", "chalk", "mono"], dark: ["late-edition", "night-ink", "scoreboard"], placement: "inline", rationale: "Schedule columns like a printed sports page: many fixtures at a glance, quiet and fast to scan." },
  scoreboard: { name: "Stadium scoreboard", typePair: "mono-scoreboard", typeScale: 1.3, baseSizePx: 16, density: 0.5, radiusPx: 6, motion: "subtle", imagery: "court", light: ["chalk", "sea", "mono"], dark: ["scoreboard", "floodlight", "court-night"], placement: "row-end", rationale: "A dark board with tabular numerals, court lines and one bright accent for the match you saved." },
  shelf: { name: "Shop shelf", typePair: "humanist", typeScale: 1.25, baseSizePx: 17, density: 0.45, radiusPx: 12, motion: "subtle", imagery: "pattern", light: ["tea-garden", "masala", "sea"], dark: ["court-night", "late-edition", "night-ink"], placement: "card-footer", rationale: "Friendly cards on a shelf, with filters on top and a shortlist that stays with you." },
  menu: { name: "Menu board", typePair: "serif-news", typeScale: 1.2, baseSizePx: 17, density: 0.65, radiusPx: 0, motion: "none", imagery: "none", light: ["masala", "newsprint", "chalk"], dark: ["late-edition", "night-ink", "scoreboard"], placement: "row-end", rationale: "A printed menu with dotted price leaders: read the whole range in one look." },
  lookbook: { name: "Lookbook", typePair: "grotesk-display", typeScale: 1.45, baseSizePx: 16, density: 0.3, radiusPx: 0, motion: "lively", imagery: "pattern", light: ["mono", "sea", "poster-paper"], dark: ["night-ink", "floodlight", "violet-night"], placement: "inline", rationale: "One large item at a time with bold type, for a shop that wants each product to feel special." },
  editorial: { name: "Editorial", typePair: "serif-news", typeScale: 1.35, baseSizePx: 18, density: 0.4, radiusPx: 0, motion: "subtle", imagery: "none", light: ["chalk", "newsprint", "mono"], dark: ["late-edition", "night-ink", "court-night"], placement: "inline", rationale: "A long-form page with a strong headline and generous reading measure." },
  stack: { name: "Card stack", typePair: "humanist", typeScale: 1.2, baseSizePx: 17, density: 0.55, radiusPx: 12, motion: "subtle", imagery: "pattern", light: ["sea", "tea-garden", "chalk"], dark: ["court-night", "scoreboard", "night-ink"], placement: "card-footer", rationale: "Each section is a card you can thumb through on a phone." },
  split: { name: "Split screen", typePair: "slab", typeScale: 1.4, baseSizePx: 17, density: 0.45, radiusPx: 4, motion: "lively", imagery: "pattern", light: ["poster-paper", "masala", "lilac"], dark: ["floodlight", "violet-night", "night-ink"], placement: "row-end", rationale: "A fixed title panel beside scrolling sections, with slab type for a confident voice." },
};

const hasConstraint = (b: Brief, label: string) => b.constraints.some((c) => c.text === label);
const avoids = (b: Brief, re: RegExp) => b.avoid.some((a) => re.test(a.text));

function sampleFixtures(sport: string | null) {
  const pairs = sport === "badminton" || sport === "tennis" || sport === "table tennis";
  const cats = pairs
    ? ["Men's singles", "Women's singles", "Mixed doubles", "Men's doubles", "Women's doubles"]
    : sport === "chess" || sport === "carrom"
      ? ["Open", "Open", "Under 19", "Under 19", "Open"]
      : ["Group A", "Group A", "Group B", "Group B", "Knockout"];
  const rounds = ["Quarter-final", "Quarter-final", "Quarter-final", "Semi-final", "Semi-final"];
  const times = ["2:00 PM", "2:30 PM", "3:15 PM", "4:00 PM", "4:45 PM"];
  const side = (i: number, cat: string) => (cat.includes("doubles") ? `Pair ${String.fromCharCode(65 + i)}` : pairs || sport === "chess" ? `Player ${String.fromCharCode(65 + i)}` : `Team ${String.fromCharCode(65 + i)}`);
  const list = cats.map((cat, i) => ({ id: `m${i + 1}`, round: rounds[i]!, category: cat, a: side(i * 2, cat), b: side(i * 2 + 1, cat), time: times[i]!, court: `Court ${(i % 2) + 1}` }));
  list.push({ id: "m6", round: "Final", category: "To be decided", a: "Winner SF1", b: "Winner SF2", time: "6:00 PM", court: "Court 1" });
  return list;
}

function sampleItems(raw: string) {
  const tea = /\b(tea|chai|cafe|coffee|kahwa)\b/i.test(raw);
  const blurb = "Sample item. Replace with your own.";
  if (tea)
    return [
      { id: "masala-chai", name: "Masala chai", price: 40, tags: ["hot", "classic"], blurb },
      { id: "lemon-tea", name: "Lemon tea", price: 30, tags: ["hot"], blurb },
      { id: "iced-peach", name: "Iced peach tea", price: 120, tags: ["cold"], blurb },
      { id: "kashmiri-kahwa", name: "Kashmiri kahwa", price: 90, tags: ["hot", "special"], blurb },
      { id: "matcha-latte", name: "Matcha latte", price: 180, tags: ["cold", "special"], blurb },
      { id: "ginger-tea", name: "Ginger tea", price: 35, tags: ["hot"], blurb },
    ];
  return ["one", "two", "three", "four", "five", "six"].map((n, i) => ({
    id: `item-${i + 1}`,
    name: `Sample item ${n}`,
    price: [60, 95, 140, 75, 220, 45][i]!,
    tags: [i % 2 ? "new" : "popular"],
    blurb,
  }));
}

export function buildContent(brief: Brief, facts: BuildFacts): { content: Content; goal: Goal; tagline: string | null } {
  if (brief.domain === "tournament") {
    return {
      content: { kind: "tournament", event: { name: brief.title, venue: null, dateText: null, organiser: null }, fixtures: sampleFixtures(facts.sport), sample: true },
      goal: { id: "save-a-match", text: "Save the 4 PM match.", kind: "saved", targetId: "m4" },
      tagline: "Sample fixtures. Replace them with your own draw.",
    };
  }
  if (brief.domain === "shop") {
    const supplied=catalogue(brief.raw);
    const items = supplied.length?supplied:sampleItems(`${brief.raw} ${brief.title}`);
    const filters: Extract<Content, { kind: "shop" }>["filters"] = [];
    if (facts.maxPrice !== null) filters.push({ id: `under-${facts.maxPrice}`, label: `Under ₹${facts.maxPrice}`, kind: "maxPrice", value: facts.maxPrice });
    const tag = items[0]!.tags[0]!;
    if(tag) filters.push({ id: `tag-${tag}`, label: tag[0]!.toUpperCase() + tag.slice(1), kind: "tag", value: tag });
    const goal: Goal =
      facts.maxPrice !== null
        ? { id: "filter-price", text: `Show only items under ₹${facts.maxPrice}.`, kind: "filtered", filterId: `under-${facts.maxPrice}` }
        : { id: "shortlist-one", text: `Shortlist ${items[0]!.name}.`, kind: "shortlisted", targetId: items[0]!.id };
    return {
      content: { kind: "shop", shop: { name: brief.title, currency: "INR", blurb: supplied.length?"Prices from your list.":"Sample items and prices. Replace them with your own." }, items, filters, sample: !supplied.length },
      goal,
      tagline: supplied.length?null:"Sample catalogue. Replace items and prices with your own.",
    };
  }
  const attending=brief.mustHave.some(m=>/RSVP/i.test(m.text));
  const named = facts.sections.length ? facts.sections : ["About", "Details", "Questions"];
  const sections: Extract<Content, { kind: "content" }>["sections"] = [
    { id: "intro", kind: "hero", heading: brief.title, body: "Add one sentence that says what this is and who it is for.", items: [] },
    ...named.slice(0, 9).map((s, i) => ({
      id: `s${i + 1}`,
      kind: (/faq|question/i.test(s) ? "faq" : /schedule|list|bring|agenda|timeline|steps/i.test(s) ? "list" : "text") as "faq" | "list" | "text",
      heading: (s[0]!.toUpperCase() + s.slice(1)).slice(0, 100),
      body: `Write your ${s.toLowerCase()} here.`.slice(0, 800),
      items: [],
    })),
    { id: attending?"rsvp":"read", kind: "cta", ...attending?{ heading: "Coming?", body: "Let the organisers know you plan to attend."}:{heading:"Finished reading?",body:"Mark this page as read on this device."}, items: [] },
  ];
  return {
    content: { kind: "content", sections, sample: true },
    goal: { id: attending?"rsvp":"read", text: attending?"Say you are coming.":"Mark the page as read.", kind: "rsvp" },
    tagline: "Placeholder copy. Replace it with your own words.",
  };
}

function pickPalette(recipe: LayoutRecipe, dark: boolean, allowed: NamedPalette[], used: Set<string>): NamedPalette {
  const ok = new Set<string>(allowed.map((p) => p.id));
  const order = [...(dark ? recipe.dark : recipe.light), ...(dark ? recipe.light : recipe.dark)];
  const id = order.find((p) => ok.has(p) && !used.has(p)) ?? allowed.find((p) => !used.has(p.id) && p.dark === dark)?.id ?? allowed[0]?.id ?? "mono";
  return PALETTES.find((p) => p.id === id)!;
}

function actionFor(brief: Brief, recipe: LayoutRecipe): PrimaryAction {
  const base = { showLabel: true, placement: recipe.placement, minTargetPx: 44, feedback: "inline" as const };
  if (brief.domain === "tournament") return { id: "save-match", label: "Save match", icon: "star", ...base };
  if (brief.domain === "shop") return { id: "shortlist", label: "Shortlist", icon: "heart", ...base };
  return { id: "rsvp", label: brief.mustHave.some(m=>/RSVP/i.test(m.text))?"I'm coming":"Mark as read", icon: "plus", ...base };
}

export function scrollChoice(brief:Brief):SiteSpec["scroll"] {
  if(brief.avoid.some(c=>/motion|scroll|animation/i.test(c.text)))return undefined;
  const picked=decisions(brief);
  return picked.includes("Scroll snap")?"snap":picked.includes("Parallax scrolling")?"depth":picked.includes("Smooth scrolling")?"glide":undefined;
}

export function buildDirections(brief: Brief, facts: BuildFacts, specId: string): Candidate[] {
  const families = bannedFamilies(brief.avoid.map((a) => a.text));
  const allowed = allowedPalettes(families);
  const night = hasConstraint(brief, "Dark, night look");
  const loud = hasConstraint(brief, "Loud, bold type");
  const clean = hasConstraint(brief, "Clean, uncluttered");
  const calm = hasConstraint(brief, "Calm and soft");
  const noMotion = hasConstraint(brief, "Motion off") || avoids(brief, /no (motion|animation|moving)/i);
  const { content, tagline } = buildContent(brief, facts);
  const used = new Set<string>();
  const layouts = LAYOUTS[brief.domain] as readonly Layout[];
  return layouts.map((layout, i) => {
    const r = RECIPES[layout];
    const dark = night ? true : brief.domain === "tournament" ? layout === "scoreboard" : false;
    const pal = pickPalette(r, dark, allowed, used);
    used.add(pal.id);
    const typeScale = Math.round(Math.min(1.6, Math.max(1.1, r.typeScale + (loud ? 0.05 : 0) - (calm ? 0.05 : 0))) * 100) / 100;
    const density = Math.round(Math.min(1, Math.max(0, r.density - (clean ? 0.1 : 0))) * 100) / 100;
    const motion: Tokens["motion"] = noMotion ? "none" : calm && r.motion === "lively" ? "subtle" : r.motion;
    const tokens: Tokens = {
      palette: { ...pal.palette },
      typePair: r.typePair,
      typeScale,
      baseSizePx: r.baseSizePx,
      density,
      radiusPx: r.radiusPx,
      motion,
      imagery: brief.domain === "tournament" ? r.imagery : r.imagery === "court" ? "pattern" : r.imagery,
      contrast: loud ? "high" : "standard",
    };
    const spec: SiteSpec = {
      schemaVersion: SCHEMA_VERSION,
      id: specId,
      revision: 0,
      scroll: noMotion?undefined:scrollChoice(brief),
      domain: brief.domain,
      title: brief.title,
      tagline,
      layout,
      tokens,
      primaryAction: actionFor(brief, r),
      content: structuredClone(content),
      locked: [],
    };
    const parsed = parseSiteSpec(spec);
    if (!parsed.ok) throw new Error(`direction ${layout} invalid: ${parsed.issues.join("; ")}`);
    const direction: Direction = {
      id: `d${i + 1}-${layout}`,
      name: r.name,
      layout,
      typePair: r.typePair,
      palette: tokens.palette,
      density,
      motion,
      imagery: tokens.imagery,
      interactions: supportedActions(spec),
      tokens,
      rationale: `${r.rationale} Palette: ${pal.name}.`.slice(0, 240),
    };
    return { direction, spec: parsed.spec };
  });
}

export function factsFromBrief(brief: Brief): BuildFacts {
  const priceText = brief.mustHave.map((m) => m.text).join(" ");
  const price = /under ₹(\d+)/.exec(priceText);
  const text = `${brief.raw} ${brief.title} ${brief.goal}`.toLowerCase();
  const sport = ["badminton", "cricket", "football", "chess", "kabaddi", "tennis", "volleyball", "basketball", "hockey", "carrom"].find((s) => text.includes(s)) ?? null;
  const sections = brief.mustHave.filter((m) => m.text.startsWith("Section: ")).map((m) => m.text.slice(9));
  return { sport, maxPrice: price ? Number(price[1]) : null, sections };
}

export function goalFor(brief: Brief): Goal {
  return buildContent(brief, factsFromBrief(brief)).goal;
}

export function recipeName(layout: Layout): string {
  return RECIPES[layout].name;
}

