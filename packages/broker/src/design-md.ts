import type { Palette } from "@intentos/contracts";
import { auditPalette } from "./contrast";

export interface DesignDoc {
  name: string;
  description: string;
  palette: Palette;
  fontDisplay: string;
  fontBody: string;
  baseSizePx: number;
  typeScale: number;
  radiusPx: number;
  spacingPx: number;
  rationale: string[];
}

const q = (s: string) => JSON.stringify(s);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function designMd(d: DesignDoc): string {
  const h1 = Math.round(d.baseSizePx * d.typeScale ** 3);
  const h2 = Math.round(d.baseSizePx * d.typeScale ** 2);
  const audit = auditPalette(d.palette);
  return `---
version: alpha
name: ${q(d.name)}
description: ${q(d.description)}
colors:
  primary: ${q(d.palette.ink)}
  secondary: ${q(d.palette.muted)}
  tertiary: ${q(d.palette.accent)}
  neutral: ${q(d.palette.bg)}
  surface: ${q(d.palette.surface)}
  on-tertiary: ${q(d.palette.accentInk)}
typography:
  h1:
    fontFamily: ${q(d.fontDisplay)}
    fontSize: ${h1}px
    fontWeight: 800
    lineHeight: 1.05
  h2:
    fontFamily: ${q(d.fontDisplay)}
    fontSize: ${h2}px
    fontWeight: 700
    lineHeight: 1.15
  body-md:
    fontFamily: ${q(d.fontBody)}
    fontSize: ${d.baseSizePx}px
    fontWeight: 400
    lineHeight: 1.5
rounded:
  md: ${d.radiusPx}px
spacing:
  md: ${d.spacingPx}px
  lg: ${d.spacingPx * 2}px
components:
  button-primary:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.on-tertiary}"
    rounded: "{rounded.md}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
  page:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.primary}"
---

## Overview

${d.description}

## Colors

${d.rationale.map((line) => `- ${line}`).join("\n") || "- Palette chosen from the brief."}

Measured contrast (WCAG 2.x ratio):

${audit.map((p) => `- ${p.name}: ${r2(p.ratio)}:1 (needs ${p.required}:1) ${p.passes ? "pass" : "FAIL"}`).join("\n")}

## Typography

Display ${d.fontDisplay}, body ${d.fontBody}, base ${d.baseSizePx}px with a ${d.typeScale} scale.

## Layout

Spacing unit ${d.spacingPx}px.

## Shapes

Corner radius ${d.radiusPx}px.

## Components

Primary buttons use the accent with its paired ink.
`;
}

export function nativeTokens(d: DesignDoc) {
  return {
    $description: d.description,
    color: Object.fromEntries(Object.entries(d.palette).map(([k, v]) => [k, { $type: "color", $value: v }])),
    font: { display: { $type: "fontFamily", $value: d.fontDisplay }, body: { $type: "fontFamily", $value: d.fontBody } },
    size: { base: { $type: "dimension", $value: `${d.baseSizePx}px` }, radius: { $type: "dimension", $value: `${d.radiusPx}px` }, space: { $type: "dimension", $value: `${d.spacingPx}px` } },
    scale: { type: { $type: "number", $value: d.typeScale } },
  };
}

