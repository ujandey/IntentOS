import type { Goal, SiteSpec } from "./sitespec";

export const SAMPLE_TOURNAMENT: SiteSpec = {
  schemaVersion: 1,
  id: "sample-badminton",
  revision: 0,
  domain: "tournament",
  title: "Campus Night Smash",
  tagline: "Sample fixtures. Replace them with your own draw.",
  layout: "scoreboard",
  tokens: {
    palette: { bg: "#0d1117", surface: "#161b22", ink: "#f2f4f3", muted: "#9aa4ad", accent: "#f5c518", accentInk: "#0d1117" },
    typePair: "mono-scoreboard",
    typeScale: 1.3,
    baseSizePx: 16,
    density: 0.5,
    radiusPx: 6,
    motion: "subtle",
    imagery: "court",
    contrast: "standard",
  },
  primaryAction: { id: "save-match", label: "Save", showLabel: false, icon: "star", placement: "inline", minTargetPx: 28, feedback: "none" },
  content: {
    kind: "tournament",
    event: { name: "Campus Night Smash", venue: null, dateText: null, organiser: null },
    fixtures: [
      { id: "m1", round: "Quarter-final", category: "Men's singles", a: "Player A", b: "Player B", time: "2:00 PM", court: "Court 1" },
      { id: "m2", round: "Quarter-final", category: "Women's singles", a: "Player C", b: "Player D", time: "2:30 PM", court: "Court 2" },
      { id: "m3", round: "Quarter-final", category: "Mixed doubles", a: "Pair E", b: "Pair F", time: "3:15 PM", court: "Court 1" },
      { id: "m4", round: "Semi-final", category: "Men's doubles", a: "Pair G", b: "Pair H", time: "4:00 PM", court: "Court 2" },
      { id: "m5", round: "Semi-final", category: "Women's doubles", a: "Pair I", b: "Pair J", time: "4:45 PM", court: "Court 1" },
    ],
    sample: true,
  },
  locked: [],
};

export const SAMPLE_GOAL: Goal = { id: "save-4pm-doubles", text: "Save the 4 PM doubles match.", kind: "saved", targetId: "m4" };

export const SAMPLE_SHOP: SiteSpec = {
  schemaVersion: 1,
  id: "sample-mira-tea",
  revision: 0,
  domain: "shop",
  title: "Mira Tea",
  tagline: "Sample catalogue. Replace items and prices with your own.",
  layout: "shelf",
  tokens: {
    palette: { bg: "#fbf7ef", surface: "#ffffff", ink: "#22201c", muted: "#6f685e", accent: "#2f6b4f", accentInk: "#ffffff" },
    typePair: "humanist",
    typeScale: 1.25,
    baseSizePx: 17,
    density: 0.45,
    radiusPx: 12,
    motion: "subtle",
    imagery: "pattern",
    contrast: "standard",
  },
  primaryAction: { id: "shortlist", label: "Shortlist", showLabel: true, icon: "heart", placement: "card-footer", minTargetPx: 44, feedback: "inline" },
  content: {
    kind: "shop",
    shop: { name: "Mira Tea", currency: "INR", blurb: "Sample items for a small tea shop." },
    items: [
      { id: "masala-chai", name: "Masala chai", price: 40, tags: ["hot", "classic"], blurb: "Sample item." },
      { id: "lemon-tea", name: "Lemon tea", price: 30, tags: ["hot"], blurb: "Sample item." },
      { id: "iced-peach", name: "Iced peach tea", price: 120, tags: ["cold"], blurb: "Sample item." },
      { id: "kashmiri-kahwa", name: "Kashmiri kahwa", price: 90, tags: ["hot", "special"], blurb: "Sample item." },
      { id: "matcha-latte", name: "Matcha latte", price: 180, tags: ["cold", "special"], blurb: "Sample item." },
    ],
    filters: [
      { id: "under-100", label: "Under ₹100", kind: "maxPrice", value: 100 },
      { id: "cold", label: "Cold drinks", kind: "tag", value: "cold" },
    ],
    sample: true,
  },
  locked: [],
};

