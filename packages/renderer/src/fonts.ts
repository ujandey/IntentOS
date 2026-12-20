import type { TypePair } from "@intentos/contracts";
import { FONT_DATA } from "./fonts.generated";

interface Face {
  family: string;
  key: string;
  weight: number;
}

export interface TypePairDef {
  display: Face;
  body: Face;
  bodyStrong: Face;
  displayFallback: string;
  bodyFallback: string;
  displayCase: "none" | "uppercase";
  displayTracking: string;
}

const face = (family: string, key: string, weight: number): Face => ({ family, key, weight });

export const TYPE_PAIRS: Record<TypePair, TypePairDef> = {
  "grotesk-display": {
    display: face("Anton", "anton-400", 400),
    body: face("Archivo", "archivo-400", 400),
    bodyStrong: face("Archivo", "archivo-700", 700),
    displayFallback: "Impact, 'Arial Narrow', sans-serif",
    bodyFallback: "system-ui, sans-serif",
    displayCase: "uppercase",
    displayTracking: "0.01em",
  },
  "serif-news": {
    display: face("DM Serif Display", "dm-serif-display-400", 400),
    body: face("Source Serif 4", "source-serif-4-400", 400),
    bodyStrong: face("Source Serif 4", "source-serif-4-700", 700),
    displayFallback: "Georgia, 'Times New Roman', serif",
    bodyFallback: "Georgia, serif",
    displayCase: "none",
    displayTracking: "-0.01em",
  },
  "mono-scoreboard": {
    display: face("JetBrains Mono", "jetbrains-mono-800", 800),
    body: face("Barlow", "barlow-400", 400),
    bodyStrong: face("Barlow", "barlow-600", 600),
    displayFallback: "ui-monospace, Menlo, monospace",
    bodyFallback: "system-ui, sans-serif",
    displayCase: "uppercase",
    displayTracking: "0.02em",
  },
  humanist: {
    display: face("Fraunces", "fraunces-600", 600),
    body: face("Source Sans 3", "source-sans-3-400", 400),
    bodyStrong: face("Source Sans 3", "source-sans-3-600", 600),
    displayFallback: "Georgia, serif",
    bodyFallback: "system-ui, sans-serif",
    displayCase: "none",
    displayTracking: "-0.015em",
  },
  slab: {
    display: face("Zilla Slab", "zilla-slab-700", 700),
    body: face("Work Sans", "work-sans-400", 400),
    bodyStrong: face("Work Sans", "work-sans-600", 600),
    displayFallback: "Rockwell, Georgia, serif",
    bodyFallback: "system-ui, sans-serif",
    displayCase: "none",
    displayTracking: "0",
  },
};

const LATIN_RANGE =
  "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";

export function fontFaceCss(pair: TypePair): string {
  const def = TYPE_PAIRS[pair];
  return [def.display, def.body, def.bodyStrong]
    .map((f) => {
      const data = FONT_DATA[f.key];
      if (!data) return "";
      return `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${f.weight};font-display:swap;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${LATIN_RANGE}}`;
    })
    .join("");
}

export function fontStacks(pair: TypePair): { display: string; body: string } {
  const def = TYPE_PAIRS[pair];
  return { display: `"${def.display.family}", ${def.displayFallback}`, body: `"${def.body.family}", ${def.bodyFallback}` };
}

export function embeddedFontBytes(pair: TypePair): number {
  const def = TYPE_PAIRS[pair];
  return [def.display, def.body, def.bodyStrong].reduce((n, f) => n + Math.floor(((FONT_DATA[f.key] ?? "").length * 3) / 4), 0);
}
