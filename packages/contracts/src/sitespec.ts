import { z } from "zod";

export const SCHEMA_VERSION = 1 as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/, "ids are lowercase slugs");
const text = (max: number) => z.string().trim().max(max);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const DomainSchema = z.enum(["tournament", "shop", "content"]);
export type Domain = z.infer<typeof DomainSchema>;

export const LAYOUTS = {
  tournament: ["poster", "newspaper", "scoreboard"],
  shop: ["shelf", "menu", "lookbook"],
  content: ["editorial", "stack", "split"],
} as const satisfies Record<Domain, readonly string[]>;
export const LayoutSchema = z.enum([...LAYOUTS.tournament, ...LAYOUTS.shop, ...LAYOUTS.content]);
export type Layout = z.infer<typeof LayoutSchema>;

export const TypePairSchema = z.enum(["grotesk-display", "serif-news", "mono-scoreboard", "humanist", "slab"]);
export type TypePair = z.infer<typeof TypePairSchema>;

export const PaletteSchema = z.strictObject({
  bg: hex,
  surface: hex,
  ink: hex,
  muted: hex,
  accent: hex,
  accentInk: hex,
});
export type Palette = z.infer<typeof PaletteSchema>;

export const TokensSchema = z.strictObject({
  palette: PaletteSchema,
  typePair: TypePairSchema,
  typeScale: z.number().min(1.1).max(1.6),
  baseSizePx: z.number().int().min(14).max(20),
  density: z.number().min(0).max(1),
  radiusPx: z.number().int().min(0).max(24),
  motion: z.enum(["none", "subtle", "lively"]),
  imagery: z.enum(["court", "pattern", "none"]),
  contrast: z.enum(["standard", "high"]),
});
export type Tokens = z.infer<typeof TokensSchema>;

export const PrimaryActionSchema = z.strictObject({
  id: id,
  label: text(24).min(1),
  showLabel: z.boolean(),
  icon: z.enum(["star", "bookmark", "heart", "plus"]),
  placement: z.enum(["inline", "row-end", "card-footer"]),
  minTargetPx: z.number().int().min(24).max(64),
  feedback: z.enum(["none", "inline", "toast"]),
});
export type PrimaryAction = z.infer<typeof PrimaryActionSchema>;

export const FixtureSchema = z.strictObject({
  id,
  round: text(40),
  category: text(40),
  a: text(60).min(1),
  b: text(60).min(1),
  time: text(20).nullable(),
  court: text(20).nullable(),
});
export type Fixture = z.infer<typeof FixtureSchema>;

export const TournamentContentSchema = z.strictObject({
  kind: z.literal("tournament"),
  event: z.strictObject({
    name: text(80).min(1),
    venue: text(80).nullable(),
    dateText: text(60).nullable(),
    organiser: text(80).nullable(),
  }),
  fixtures: z.array(FixtureSchema).min(1).max(40),
  sample: z.boolean(),
});

export const ItemSchema = z.strictObject({
  id,
  name: text(60).min(1),
  price: z.number().nonnegative().max(1_000_000).nullable(),
  tags: z.array(text(24)).max(6),
  blurb: text(160),
});
export type Item = z.infer<typeof ItemSchema>;

export const FilterSchema = z.discriminatedUnion("kind", [
  z.strictObject({ id, label: text(32).min(1), kind: z.literal("maxPrice"), value: z.number().nonnegative() }),
  z.strictObject({ id, label: text(32).min(1), kind: z.literal("tag"), value: text(24).min(1) }),
]);
export type Filter = z.infer<typeof FilterSchema>;

export const ShopContentSchema = z.strictObject({
  kind: z.literal("shop"),
  shop: z.strictObject({ name: text(80).min(1), currency: z.enum(["INR", "USD", "EUR"]), blurb: text(200) }),
  items: z.array(ItemSchema).min(1).max(60),
  filters: z.array(FilterSchema).max(8),
  sample: z.boolean(),
});

export const SectionSchema = z.strictObject({
  id,
  kind: z.enum(["hero", "text", "list", "cta", "faq"]),
  heading: text(100).min(1),
  body: text(800).nullable(),
  items: z.array(text(160)).max(12),
});
export type Section = z.infer<typeof SectionSchema>;

export const FlexContentSchema = z.strictObject({
  kind: z.literal("content"),
  sections: z.array(SectionSchema).min(1).max(12),
  sample: z.boolean(),
});

export const ContentSchema = z.discriminatedUnion("kind", [TournamentContentSchema, ShopContentSchema, FlexContentSchema]);
export type Content = z.infer<typeof ContentSchema>;
export type TournamentContent = z.infer<typeof TournamentContentSchema>;
export type ShopContent = z.infer<typeof ShopContentSchema>;
export type FlexContent = z.infer<typeof FlexContentSchema>;

export const GoalSchema = z.discriminatedUnion("kind", [
  z.strictObject({ id, text: text(120).min(1), kind: z.literal("saved"), targetId: id }),
  z.strictObject({ id, text: text(120).min(1), kind: z.literal("shortlisted"), targetId: id }),
  z.strictObject({ id, text: text(120).min(1), kind: z.literal("filtered"), filterId: id }),
  z.strictObject({ id, text: text(120).min(1), kind: z.literal("rsvp") }),
]);
export type Goal = z.infer<typeof GoalSchema>;

export const SiteSpecSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    scroll: z.enum(["glide","depth","snap"]).optional(),
    id,
    revision: z.number().int().nonnegative(),
    domain: DomainSchema,
    title: text(80).min(1),
    tagline: text(160).nullable(),
    layout: LayoutSchema,
    tokens: TokensSchema,
    primaryAction: PrimaryActionSchema,
    content: ContentSchema,
    locked: z.array(z.string().max(64)).max(32),
  })
  .superRefine((s, ctx) => {
    if (s.content.kind !== s.domain) ctx.addIssue({ code: "custom", path: ["content", "kind"], message: "content kind must match domain" });
    if (!(LAYOUTS[s.domain] as readonly string[]).includes(s.layout))
      ctx.addIssue({ code: "custom", path: ["layout"], message: `layout ${s.layout} is not available for ${s.domain}` });
  });
export type SiteSpec = z.infer<typeof SiteSpecSchema>;

export function parseSiteSpec(raw: unknown): { ok: true; spec: SiteSpec } | { ok: false; issues: string[] } {
  const r = SiteSpecSchema.safeParse(raw);
  return r.success ? { ok: true, spec: r.data } : { ok: false, issues: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}

export function targetIds(spec: SiteSpec): string[] {
  switch (spec.content.kind) {
    case "tournament":
      return spec.content.fixtures.map((f) => f.id);
    case "shop":
      return spec.content.items.map((i) => i.id);
    case "content":
      return spec.content.sections.map((s) => s.id);
  }
}

export function filterIds(spec: SiteSpec): string[] {
  return spec.content.kind === "shop" ? spec.content.filters.map((f) => f.id) : [];
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

export function canonicalJson(v: unknown): string {
  return stable(v);
}

export async function digestSpec(spec: SiteSpec): Promise<string> {
  const bytes = new TextEncoder().encode(stable(spec));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const PLAYTEST_FILE_FORMAT = "intentos.playtest.v1" as const;

const PlaytestFileSchema = z.strictObject({ format: z.literal(PLAYTEST_FILE_FORMAT), spec: z.unknown(), goal: GoalSchema });
export type PlaytestFile = { format: typeof PLAYTEST_FILE_FORMAT; spec: SiteSpec; goal: Goal };

export function goalFitsSpec(spec: SiteSpec, goal: Goal): boolean {
  switch (goal.kind) {
    case "saved":
      return spec.domain === "tournament" && targetIds(spec).includes(goal.targetId);
    case "shortlisted":
      return spec.domain === "shop" && targetIds(spec).includes(goal.targetId);
    case "filtered":
      return spec.domain === "shop" && filterIds(spec).includes(goal.filterId);
    case "rsvp":
      return spec.domain === "content";
  }
}

export function parsePlaytestFile(raw: unknown): { ok: true; spec: SiteSpec; goal: Goal | null } | { ok: false; issues: string[] } {
  if (raw && typeof raw === "object" && "format" in raw) {
    const file = PlaytestFileSchema.safeParse(raw);
    if (!file.success) return { ok: false, issues: file.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
    const spec = parseSiteSpec(file.data.spec);
    if (!spec.ok) return { ok: false, issues: spec.issues.map((i) => `spec.${i}`) };
    if (!goalFitsSpec(spec.spec, file.data.goal)) return { ok: false, issues: ["goal: the task does not match anything on this page"] };
    return { ok: true, spec: spec.spec, goal: file.data.goal };
  }
  const spec = parseSiteSpec(raw);
  return spec.ok ? { ok: true, spec: spec.spec, goal: null } : spec;
}

