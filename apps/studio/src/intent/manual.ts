import { catalogue } from "../shared/catalogue";
import { unsupportedTask } from "../../../../shared/advisor";
import type { Brief, Constraint, Domain } from "@intentos/contracts";
import { COLOUR_WORDS } from "../shared/color";
import { countHits, fuzzyHas, normalizeInput, titleCase, words } from "./text";

export const OUTSIDE_KINDS = ["video", "game", "slides", "app", "audio", "3d"] as const;
export type OutsideKind = (typeof OUTSIDE_KINDS)[number];

const KW = {
  website: ["website", "site", "webpage", "page", "landing", "homepage", "portfolio"],
  tournament: ["tournament", "fixtures", "fixture", "match", "matches", "league", "bracket", "championship", "badminton", "cricket", "football", "chess", "kabaddi", "tennis", "volleyball", "basketball", "sports", "khel"],
  shop: ["shop", "store", "cafe", "tea", "chai", "menu", "catalogue", "catalog", "products", "sell", "price", "prices", "₹", "rupees", "bakery", "boutique", "dukaan", "kirana", "coffee", "items", "buy", "order"],
  outside: {
    video: ["video", "reel", "reels", "film", "trailer", "vlog", "clip", "youtube"],
    game: ["game", "gameplay", "playable", "simulator"],
    slides: ["slides", "deck", "presentation", "ppt", "powerpoint"],
    app: ["android app", "ios app", "mobile app", "app store"],
    audio: ["podcast", "song", "jingle", "soundtrack"],
    "3d": ["3d model", "blender", "mesh"],
  } satisfies Record<OutsideKind, string[]>,
};

const SPORTS = ["badminton", "cricket", "football", "chess", "kabaddi", "tennis", "volleyball", "basketball", "table tennis", "hockey", "carrom"];

const HINGLISH = ["bhai", "ke", "ka", "ki", "dikha", "dikhao", "bilkul", "nahi", "nahin", "pe", "hai", "ho", "karo", "banao", "bana", "mujhe", "chahiye", "aur", "yaar", "accha", "wala", "wali", "kuch", "sab", "mat", "hona", "ekdum"];
const STOP_BEFORE_NEG = new Set(["ye", "yeh", "wo", "woh", "mujhe", "hum", "main", "koi", "kuch", "bhi", "toh", "to", "ho", "hai", "chahiye", "is", "it", "that"]);

export interface ManualFacts {
  brief: Brief;
  kind: OutsideKind | null;
  sport: string | null;
  maxPrice: number | null;
  sections: string[];
  titleStated: boolean;
}

function c(text: string, evidence: string, confidence: Constraint["confidence"], scope: Constraint["scope"]): Constraint {
  return { text: text.slice(0, 160), evidence: evidence.slice(0, 200), confidence, scope };
}

export function detectLanguage(text: string, tokens: string[]): Brief["language"] {
  if (/[\u0980-\u09FF]/.test(text)) return "bn";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  const h = tokens.filter((t) => HINGLISH.includes(t)).length;
  if (h >= 2 || (tokens.length > 0 && h / tokens.length > 0.15)) return "hinglish";
  if (/[^\x00-\x7F₹’“”‘—–…]/.test(text.replace(/[\p{Emoji_Presentation}]/gu, ""))) return "other";
  return "en";
}

function outsideKind(tokens: string[]): OutsideKind | null {
  if (countHits(tokens, KW.website) > 0) return null;
  for (const k of OUTSIDE_KINDS) if (countHits(tokens, KW.outside[k]) > 0) return k;
  return null;
}

export function domainScores(tokens: string[], text: string): Record<Domain, number> {
  const t = countHits(tokens, KW.tournament);
  let s = countHits(tokens, KW.shop) + (/दुकान|দোকান|\bduka+n(?:daar)?\b/i.test(text)?2:0);
  if (/₹|\brs\.?\s*\d|\binr\b/i.test(text)) s += 1;
  return { tournament: t, shop: s, content: 0 };
}

const QUOTE = /["“”‘’']([^"“”‘’']{2,80})["“”‘’']/;
const NAMED = /\b(?:for|called|named|naam|titled)\s+(?:our\s+|my\s+|the\s+|a\s+|an\s+)?((?:[\p{Lu}\p{N}][\p{L}\p{N}'&.-]*)(?:\s+(?:of|and|&|the|[\p{Lu}\p{N}][\p{L}\p{N}'&.-]*))*)/u;
const CAPS = /(?:^|[^.!?]\s)((?:[\p{Lu}][\p{L}'&-]+|[\p{Lu}]{2,})(?:\s+(?:[\p{Lu}][\p{L}'&-]+|[\p{Lu}]{2,}))+)/u;
const NOT_NAMES = new Set(["I", "Make", "Build", "Create", "Please", "Bro", "Bhai", "Website", "Site"]);

function trimName(n: string): string {
  return n.replace(/\s+(?:of|and|&|the)$/i, "").replace(/[.,]+$/, "").trim();
}

function findTitle(text: string): { title: string; stated: boolean } | null {
  const q = QUOTE.exec(text);
  if (q && /\p{L}/u.test(q[1]!) && !/\b(?:s|t|re|ll|ve|m|d)\b/.test(q[1]!.slice(0, 2))) return { title: q[1]!.trim(), stated: true };
  const n = NAMED.exec(text);
  if (n) {
    const name = trimName(n[1]!.split(/\.\s+/)[0]!);
    if (name && !NOT_NAMES.has(name)) return { title: name, stated: true };
  }
  const m = CAPS.exec(text);
  if (m) {
    const name = trimName(m[1]!.split(/\.\s+/)[0]!.split(/\s+/).filter((w) => !NOT_NAMES.has(w)).join(" "));
    if (name.includes(" ") || name.length > 3) return { title: name, stated: true };
  }
  return null;
}

function findExclusions(text: string): Constraint[] {
  const out: Constraint[] = [];
  const seen = new Set<string>();
  const add = (phrase: string, evidence: string) => {
    const p = phrase.toLowerCase().replace(/[.,!?]+$/, "").trim();
    if (!p || STOP_BEFORE_NEG.has(p) || p === "one" || p === "need" || p === "too" || seen.has(p)) return;
    seen.add(p);
    const colour = COLOUR_WORDS[p.split(" ")[0]!];
    const label = colour ? `No ${colour}` : `No ${p}`;
    if (colour) {
      if (seen.has(`colour:${colour}`)) return;
      seen.add(`colour:${colour}`);
    }
    out.push(c(label, evidence, "stated", colour || /colou?r|gradient|font|animation|motion|emoji/.test(p) ? "design" : "content"));
  };
  const en = /\b(?:no|without|avoid|never|don'?t (?:use|want|add|put)|do not (?:use|want|add)|skip|zero|not)\s+(?:any\s+|more\s+)?((?!too\b|very\b|a\b|the\b)[\p{L}-]+(?:\s+(?:photos|images|colou?rs?|text|animations?|popups?|testimonials?|ads))?)/giu;
  for (const m of text.matchAll(en)) add(m[1]!, m[0]);
  const hi = /([\p{L}-]+)\s+(?:bilkul\s+|ekdum\s+|bhi\s+)?(?:nahi|nahin|nai|mat|na)\b/giu;
  for (const m of text.matchAll(hi)) add(m[1]!, m[0]);
  return out.slice(0, 16);
}

function findSections(text: string): string[] {
  const m = /\b(?:with|show|include|including|sections?:?|has|having)\s+((?:[\p{L}\s'-]+,\s*)+(?:and\s+)?[\p{L}\s'-]+)/iu.exec(text);
  if (!m) return [];
  return m[1]!
    .split(/,|\band\b/i)
    .map((s) => s.trim().replace(/^(?:a|an|the|our|my)\s+/i, ""))
    .filter((s) => s.length > 1 && s.length < 60 && s.split(" ").length <= 5 && !/\b(should|rsvp|register|sign up|able to|can)\b/i.test(s))
    .slice(0, 8);
}

export function manualFacts(raw: string, opts: { id: string; revision: number }): ManualFacts {
  const { text, truncated } = normalizeInput(raw);
  const tokens = words(text);
  const language = detectLanguage(text, tokens);
  const kind = unsupportedTask(text) ?? outsideKind(tokens) ?? (/\b(?:portfolio|blog|resume|documentation|dashboard)\b/i.test(text) && !/\brsvp\b/i.test(text) ? "app" : null);
  const scores = domainScores(tokens, text);
  const domain: Domain = kind ? "content" : scores.tournament === 0 && scores.shop === 0 ? "content" : scores.shop > scores.tournament ? "shop" : "tournament";
  const sport = SPORTS.find((s) => fuzzyHas(tokens, s)) ?? null;
  const priceM = /(?:under|below|upto|up to|less than|within|max|neeche|se kam)\s*(?:₹|rs\.?|inr|rupees)?\s*(\d{1,7})/i.exec(text) ?? /(?:₹|rs\.?)\s*(\d{1,7})\s*(?:se\s+kam|ke\s+neeche|or less|and under)/i.exec(text);
  const maxPrice = priceM ? Number(priceM[1]) : null;
  const sections = domain === "content" ? findSections(text) : [];

  const found = findTitle(text);
  let title: string;
  let titleStated = false;
  if (found) {
    title = found.title;
    titleStated = found.stated;
  } else if (domain === "tournament") {
    const place = /\b(campus|college|school|university|hostel|office|society|club)\b/i.exec(text)?.[1];
    title = titleCase([place, sport, "tournament"].filter(Boolean).join(" "));
  } else if (domain === "shop") title = "Your shop";
  else if (kind) title = `Your ${kind === "3d" ? "3D model" : kind}`;
  else title = sections.length ? "Your page" : "Your page";
  title = title.slice(0, 80);

  const mustHave: Constraint[] = [];
  const constraints: Constraint[] = [];
  const evidenceOf = (re: RegExp) => re.exec(text)?.[0] ?? "";
  if (domain === "tournament") {
    const ev = evidenceOf(/[^,.]*\b(?:fixtures?|schedule|draw|matches)\b[^,.]*/i);
    mustHave.push(c("Show the fixtures", ev || "tournament request", ev ? "stated" : "inferred", "content"));
    const sv = evidenceOf(/[^,.]*\b(?:save|bookmark|star|favourite|favorite)\b[^,.]*/i);
    mustHave.push(c("Let visitors save a match", sv || "a fixture list is easier to follow with saved matches", sv ? "stated" : "inferred", "interaction"));
  }
  if (domain === "shop") {
    if (maxPrice !== null) mustHave.push(c(`Filter items under ₹${maxPrice}`, priceM![0], "stated", "interaction"));
    const sl = evidenceOf(/[^,.]*\b(?:shortlist|wishlist|favourites?|save)\b[^,.]*/i);
    mustHave.push(c("Let visitors shortlist items", sl || "a catalogue needs a way to keep picks", sl ? "stated" : "inferred", "interaction"));
  }
  if (domain === "content") {
    for (const s of sections) mustHave.push(c(`Section: ${s}`, s, "stated", "content"));
    const rv = evidenceOf(/[^,.]*\b(?:rsvp|register|sign ?up|join|attend)\b[^,.]*/i);
    if (!kind && rv && !/\b(?:no|avoid|without|not)\b/i.test(rv)) mustHave.push(c("Let visitors RSVP", rv || "a page needs one useful action", rv ? "stated" : "inferred", "interaction"));
  }
  const phone = evidenceOf(/[^,.]*\b(?:phone|mobile|android|iphone|smartphone)\b[^,.]*/i);
  if (phone) constraints.push(c("Easy to use on a phone", phone, "stated", "platform"));
  const styles: [RegExp, string][] = [
    [/\b(?:night|dark|raat|midnight)\b/i, "Dark, night look"],
    [/\b(?:loud|bold|energetic|josh|hype|punchy)\b/i, "Loud, bold type"],
    [/\b(?:clean|minimal|simple|saaf|uncluttered|neat)\b/i, "Clean, uncluttered"],
    [/\b(?:calm|quiet|soft|gentle|cosy|cozy)\b/i, "Calm and soft"],
    [/\b(?:formal|serious|professional|academic)\b/i, "Formal tone"],
    [/\b(?:playful|fun|masti)\b/i, "Playful"],
  ];
  for (const [re, label] of styles) {
    const ev = re.exec(text)?.[0];
    if (ev) constraints.push(c(label, ev, "stated", "design"));
  }
  const avoid = findExclusions(text);
  if (avoid.some((a) => /no (?:animation|motion|moving)/i.test(a.text))) constraints.push(c("Motion off", "no animation", "stated", "design"));

  const uncertain: string[] = [];
  const assumptions: string[] = [];
  if (truncated) assumptions.push("Only the first 4000 characters were read.");
  if (!titleStated) uncertain.push("Name not given; a placeholder title is used.");
  if (domain === "tournament") {
    uncertain.push("No fixture list supplied; sample fixtures are shown until you add yours.");
    uncertain.push("No date given; the date is left empty.");
  }
  if (domain === "shop" && !catalogue(text).length) uncertain.push("No item list supplied; sample items and prices are shown until you add yours.");
  if (kind) assumptions.push(`A ${kind} is outside the website renderer, so this is a plan and files only.`);

  const acceptance: string[] = [];
  for (const a of avoid) acceptance.push(`${a.text} anywhere in the authored design`);
  for (const m of mustHave.filter((x) => x.scope === "interaction")) acceptance.push(`${m.text} works with mouse, keyboard and touch`);
  if (phone) acceptance.push("No horizontal scrolling at 360 px and 44 px touch targets");

  const references = (text.match(/https?:\/\/[^\s)]+/g) ?? []).slice(0, 6).map((u) => u.slice(0, 200));
  const audience = /\b(?:students?|college|campus|hostel)\b/i.test(text)
    ? "Students on campus"
    : domain === "shop"
      ? "Customers browsing on their phone"
      : domain === "tournament"
        ? "Players and spectators"
        : "Visitors";
  const goal =
    domain === "tournament"
      ? "Find a match fast and keep track of it"
      : domain === "shop"
        ? maxPrice !== null
          ? `Find something under ₹${maxPrice} and shortlist it`
          : "Browse the items and shortlist favourites"
        : kind
          ? `Plan the ${kind} and gather its files`
          : "Read the page and take the main action";

  const brief: Brief = {
    id: opts.id,
    raw: text,
    language,
    domain,
    outsideRenderer: kind !== null,
    audience,
    goal,
    title,
    mustHave: mustHave.slice(0, 16),
    avoid,
    constraints: constraints.slice(0, 16),
    uncertain: uncertain.slice(0, 8),
    assumptions: assumptions.slice(0, 8),
    references,
    acceptance: acceptance.slice(0, 12),
    budget: { currency: "INR", maxApiFee: 0 },
    origin: "manual",
    revision: opts.revision,
  };
  return { brief, kind, sport, maxPrice, sections, titleStated };
}

export function manualBrief(raw: string, opts: { id: string; revision: number }): Brief {
  return manualFacts(raw, opts).brief;
}

