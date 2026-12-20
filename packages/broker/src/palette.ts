import { PaletteSchema, type CapabilityRequest, type Palette } from "@intentos/contracts";

export const DEFAULT_PALETTE: Palette = { bg: "#0d1117", surface: "#161b22", ink: "#f2f4f3", muted: "#9aa4ad", accent: "#f5c518", accentInk: "#0d1117" };

export function paletteFrom(req: CapabilityRequest): Palette {
  const c = req.constraints;
  const candidate = {
    bg: c.bg ?? DEFAULT_PALETTE.bg,
    surface: c.surface ?? DEFAULT_PALETTE.surface,
    ink: c.ink ?? DEFAULT_PALETTE.ink,
    muted: c.muted ?? DEFAULT_PALETTE.muted,
    accent: c.accent ?? DEFAULT_PALETTE.accent,
    accentInk: c.accentInk ?? DEFAULT_PALETTE.accentInk,
  };
  return PaletteSchema.parse(candidate);
}

