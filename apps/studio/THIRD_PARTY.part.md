## apps/studio third-party packages and fonts

Verified 2026-12-19 by reading `name`, `version` and `license` from each installed `package.json` under `node_modules` (and the bundled LICENSE file for fonts). All versions are pinned exactly in `apps/studio/package.json`.

| Package | Version | License | Purpose | Shipped to the browser |
|---|---|---|---|---|
| fastify | 5.12.10 | MIT | Loopback HTTP server for UI and API | no |
| @fastify/static | 11.0.0 | MIT | Serves the compiled UI from `dist/ui` | no |
| react | 19.3.1 | MIT | Studio UI | yes |
| react-dom | 19.3.1 | MIT | Studio UI | yes |
| zod | 4.6.7 | MIT | Request validation, Qwen wire schema and its JSON Schema (`z.toJSONSchema`) | yes (shared code) |
| fflate | 0.8.4 | MIT | Builds the export ZIP (`zipSync`); tests unzip with it | no |
| tsx | 4.23.16 | MIT | Runs the TypeScript server and scripts (`start`, `doctor`, `challenge:9b`) | no |
| vite | 8.4.4 | MIT | Builds the UI (dev only) | no |
| @vitejs/plugin-react | 6.3.1 | MIT | JSX transform (dev only) | no |
| @types/react | 19.3.4 | MIT | Types (dev only) | no |
| @types/react-dom | 19.3.0 | MIT | Types (dev only) | no |
| @types/node | 26.6.12 | MIT | Types (dev only) | no |
| @playwright/test | 1.66.1 | Apache-2.0 | End-to-end tests with system Chrome (`channel: "chrome"`); no browser download | no |
| @axe-core/playwright | 4.14.1 | MPL-2.0 | Accessibility scan in e2e tests (pulls axe-core 4.14.1, MPL-2.0) | no |

| Font | Package and version | License | Use | How verified |
|---|---|---|---|---|
| IBM Plex Sans (latin 400, 500, 600) | @fontsource/ibm-plex-sans 5.3.1 | OFL-1.1 | Studio editorial sans, bundled into `dist/ui/assets` by Vite; no external font requests | `LICENSE` in the package states SIL OFL 1.1, Copyright 2019 IBM Corp. |
| IBM Plex Mono (latin 400, 500) | @fontsource/ibm-plex-mono 5.3.2 | OFL-1.1 | Mono numerals in the inspector, metrics and progress | package.json license field and bundled LICENSE |

Workspace packages used at runtime: `@intentos/contracts`, `@intentos/renderer`, `@intentos/broker` (first-party, see their own notices).

