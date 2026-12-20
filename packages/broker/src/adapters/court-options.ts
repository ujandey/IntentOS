import type { CapabilityRequest } from "@intentos/contracts";
import type { CourtSvgOptions } from "../court";

export function courtOptions(req: CapabilityRequest): CourtSvgOptions {
  const c = req.constraints;
  const opts: CourtSvgOptions = {};
  if (c.orientation === "landscape" || c.orientation === "portrait") opts.orientation = c.orientation;
  if (c.lines === "ink" || c.lines === "accent") opts.lines = c.lines;
  if (typeof c.shuttle === "boolean") opts.shuttle = c.shuttle;
  if (typeof c.title === "string") opts.title = c.title.slice(0, 80);
  return opts;
}

