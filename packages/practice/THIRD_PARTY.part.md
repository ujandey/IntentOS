# Third-party components in @intentos/practice

How I verified each license: I read the LICENSE file under `node_modules/<package>/` and the `version` field of its installed `package.json` on 2026-12-19.

## Bundled into generated output

| Package | Version | License | Purpose |
|---|---|---|---|
| three | 0.187.0 | MIT (Copyright 2010-2026 three.js authors) | WebGL renderer, procedural geometry and `GLTFExporter` for the 3D practice scene. Bundled by esbuild into `src/runtime.generated.ts` and inlined in the standalone HTML. The full MIT notice is embedded as an HTML comment in every generated page. |

## Runtime, not shipped in the page

| Package | Version | License | Purpose |
|---|---|---|---|
| zod | 4.6.7 | MIT | Validates the `game.physics` JSON config artifact in `src/physics-adapter.ts` (Node side only, not bundled) |

## Build and test only (never shipped in output)

| Package | Version | License | Purpose |
|---|---|---|---|
| esbuild | 0.28.2 | MIT | Bundles `src/app.ts` into `src/runtime.generated.ts` |
| playwright | 1.66.1 | Apache-2.0 | Browser tests with the system Chrome (`channel: "chrome"`); it downloads no browsers |
| axe-core | 4.14.1 | MPL-2.0 | Accessibility checks in the browser tests. Injected at test time only |
| @types/three | 0.187.0 | MIT | Type declarations for three |
| @types/node | 26.6.12 | MIT | Type declarations for Node in tests and the adapter |

`GLTFLoader` from three 0.187.0 is used only in the browser test to reload the exported GLB in Node. It is not bundled.

All other code is original: the court, net, racket, shuttle and feeder geometry, the shuttle physics, the 2D drill and the procedural hit sound. No game assets, textures, sounds or models from other sources are included.
