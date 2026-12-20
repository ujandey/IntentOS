import { z } from "zod";
import { DomainSchema, LayoutSchema, PaletteSchema, TokensSchema, TypePairSchema } from "./sitespec";

const short = (max: number) => z.string().trim().max(max);

export const OriginSchema = z.enum(["qwen", "manual", "user"]);
export type Origin = z.infer<typeof OriginSchema>;

export const ConstraintSchema = z.strictObject({
  text: short(160).min(1),
  evidence: short(200),
  confidence: z.enum(["stated", "inferred", "placeholder"]),
  scope: z.enum(["content", "design", "interaction", "platform"]),
});
export type Constraint = z.infer<typeof ConstraintSchema>;

export const BriefSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
  raw: z.string().max(4000),
  language: z.enum(["en", "hi", "hinglish", "bn", "other"]),
  domain: DomainSchema,
  outsideRenderer: z.boolean(),
  audience: short(160),
  goal: short(200),
  title: short(80),
  mustHave: z.array(ConstraintSchema).max(16),
  avoid: z.array(ConstraintSchema).max(16),
  constraints: z.array(ConstraintSchema).max(16),
  uncertain: z.array(short(160)).max(8),
  assumptions: z.array(short(160)).max(8),
  references: z.array(short(200)).max(6),
  acceptance: z.array(short(160)).max(12),
  budget: z.strictObject({ currency: z.literal("INR"), maxApiFee: z.number().nonnegative() }),
  origin: OriginSchema,
  revision: z.number().int().nonnegative(),
});
export type Brief = z.infer<typeof BriefSchema>;

export const DirectionSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/),
  name: short(40).min(1),
  layout: LayoutSchema,
  typePair: TypePairSchema,
  palette: PaletteSchema,
  density: z.number().min(0).max(1),
  motion: TokensSchema.shape.motion,
  imagery: TokensSchema.shape.imagery,
  interactions: z.array(short(40)).max(6),
  tokens: TokensSchema,
  rationale: short(240),
});
export type Direction = z.infer<typeof DirectionSchema>;

