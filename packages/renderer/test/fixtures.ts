import { SAMPLE_SHOP, SAMPLE_TOURNAMENT, type Layout, type SiteSpec } from "@intentos/contracts";

export const SAMPLE_CONTENT: SiteSpec = {
  schemaVersion: 1,
  id: "sample-poster-night",
  revision: 0,
  domain: "content",
  title: "Research Poster Night",
  tagline: "Sample page. Replace the sections with your own event details.",
  layout: "editorial",
  tokens: {
    palette: { bg: "#f4f1ea", surface: "#ffffff", ink: "#1d1c1a", muted: "#5f5a52", accent: "#b3401f", accentInk: "#ffffff" },
    typePair: "serif-news",
    typeScale: 1.28,
    baseSizePx: 17,
    density: 0.4,
    radiusPx: 4,
    motion: "subtle",
    imagery: "pattern",
    contrast: "standard",
  },
  primaryAction: { id: "rsvp", label: "I will attend", showLabel: true, icon: "plus", placement: "card-footer", minTargetPx: 44, feedback: "inline" },
  content: {
    kind: "content",
    sections: [
      { id: "intro", kind: "hero", heading: "Show your research to the whole department", body: "Sample text. Students pin up one poster each and explain it in two minutes.", items: [] },
      { id: "about", kind: "text", heading: "What happens", body: "Sample text. Each presenter gets a board and a short slot.\n\nVisitors walk around, ask questions and leave notes.", items: [] },
      { id: "bring", kind: "list", heading: "What to bring", body: null, items: ["A printed A1 poster", "Your student ID", "Two questions you want feedback on"] },
      { id: "faq", kind: "faq", heading: "Questions", body: null, items: ["Can first-year students present? Yes, any year can.", "Is there a fee? No."] },
      { id: "join", kind: "cta", heading: "Tell us you are coming", body: "Sample text. This only records your answer in this page.", items: [] },
    ],
    sample: true,
  },
  locked: [],
};

export const ALL: Record<Layout, SiteSpec> = {
  poster: { ...SAMPLE_TOURNAMENT, layout: "poster", tokens: { ...SAMPLE_TOURNAMENT.tokens, typePair: "grotesk-display", palette: { bg: "#f3efe4", surface: "#ffffff", ink: "#141414", muted: "#5c5850", accent: "#d6381c", accentInk: "#ffffff" } } },
  newspaper: { ...SAMPLE_TOURNAMENT, layout: "newspaper", tokens: { ...SAMPLE_TOURNAMENT.tokens, typePair: "serif-news", palette: { bg: "#f5f2ea", surface: "#fbfaf6", ink: "#1b1a18", muted: "#5d5950", accent: "#1f4fa8", accentInk: "#ffffff" } }, primaryAction: { ...SAMPLE_TOURNAMENT.primaryAction, placement: "row-end" } },
  scoreboard: SAMPLE_TOURNAMENT,
  shelf: SAMPLE_SHOP,
  menu: { ...SAMPLE_SHOP, layout: "menu", tokens: { ...SAMPLE_SHOP.tokens, typePair: "slab", palette: { bg: "#1f2a24", surface: "#27352d", ink: "#f3efe3", muted: "#b9c2b5", accent: "#e9b949", accentInk: "#1f2a24" } }, primaryAction: { ...SAMPLE_SHOP.primaryAction, placement: "row-end", showLabel: false, icon: "plus" } },
  lookbook: { ...SAMPLE_SHOP, layout: "lookbook", tokens: { ...SAMPLE_SHOP.tokens, typePair: "humanist", radiusPx: 0, palette: { bg: "#efe9df", surface: "#e4dccd", ink: "#2a2420", muted: "#655b52", accent: "#7a3b2e", accentInk: "#ffffff" } }, primaryAction: { ...SAMPLE_SHOP.primaryAction, placement: "inline", feedback: "toast" } },
  editorial: SAMPLE_CONTENT,
  stack: { ...SAMPLE_CONTENT, layout: "stack", tokens: { ...SAMPLE_CONTENT.tokens, typePair: "grotesk-display", palette: { bg: "#eceef2", surface: "#ffffff", ink: "#16181d", muted: "#545a66", accent: "#2b50d6", accentInk: "#ffffff" } }, primaryAction: { ...SAMPLE_CONTENT.primaryAction, placement: "row-end" } },
  split: { ...SAMPLE_CONTENT, layout: "split", tokens: { ...SAMPLE_CONTENT.tokens, typePair: "humanist", imagery: "court", palette: { bg: "#fbfbf8", surface: "#eef3ee", ink: "#18201b", muted: "#55605a", accent: "#2f6b4f", accentInk: "#ffffff" } } },
};
