# Third-party components in @intentos/renderer

How I verified each license: I read the `license` field in the installed `package.json` and the bundled LICENSE file under `node_modules/` on 2026-12-19. For every font package, the LICENSE file contains "SIL Open Font License, Version 1.1".

## Embedded in generated output

`src/fonts.generated.ts` holds these fonts. They are latin-subset woff2 files, base64-encoded and inlined into exported HTML. OFL 1.1 permits embedding and redistribution as long as the fonts are not sold on their own.

| Package | Version | License | File embedded | Used by type pair |
|---|---|---|---|---|
| @fontsource/anton | 5.3.1 | OFL-1.1 | anton-latin-400-normal.woff2 | grotesk-display (display) |
| @fontsource/archivo | 5.3.1 | OFL-1.1 | archivo-latin-400/700-normal.woff2 | grotesk-display (body) |
| @fontsource/dm-serif-display | 5.3.1 | OFL-1.1 | dm-serif-display-latin-400-normal.woff2 | serif-news (display) |
| @fontsource/source-serif-4 | 5.3.2 | OFL-1.1 | source-serif-4-latin-400/700-normal.woff2 | serif-news (body) |
| @fontsource/jetbrains-mono | 5.3.1 | OFL-1.1 | jetbrains-mono-latin-800-normal.woff2 | mono-scoreboard (display) |
| @fontsource/barlow | 5.3.1 | OFL-1.1 | barlow-latin-400/600-normal.woff2 | mono-scoreboard (body) |
| @fontsource/fraunces | 5.3.2 | OFL-1.1 | fraunces-latin-600-normal.woff2 | humanist (display) |
| @fontsource/source-sans-3 | 5.3.2 | OFL-1.1 | source-sans-3-latin-400/600-normal.woff2 | humanist (body) |
| @fontsource/zilla-slab | 5.3.1 | OFL-1.1 | zilla-slab-latin-700-normal.woff2 | slab (display) |
| @fontsource/work-sans | 5.3.1 | OFL-1.1 | work-sans-latin-400/600-normal.woff2 | slab (body) |

Each page embeds only its own type pair, which is three files. Measured raw bytes per pair: grotesk-display 47,820; serif-news 66,549; mono-scoreboard 66,207; humanist 49,461; slab 66,987. Base64 adds about a third on top. All 15 files total 297,024 raw bytes.

## Build and test only (never shipped in output)

| Package | Version | License | Purpose |
|---|---|---|---|
| esbuild | 0.28.2 | MIT | Bundles `src/runtime/main.ts` into `src/runtime.generated.ts` |
| playwright | 1.66.1 | Apache-2.0 | Browser tests with the system Chrome (`channel: "chrome"`); it downloads no browsers |
| axe-core | 4.14.1 | MPL-2.0 | Accessibility checks in the browser tests. Injected at test time only |

All other code is original. That covers the procedural court SVG, the pattern art, the icons and the layouts.
