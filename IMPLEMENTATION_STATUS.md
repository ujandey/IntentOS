## Live Studio follow-up (supersedes earlier Ollama availability notes)

Windows Ollama 0.40.24, qwen3.5:4b d8b0f5e9760c, 4096 context, GPU. Initial cold request fell back after 90 seconds. Warm-up reported 133.7 seconds load time. Windows deadline increased to 240 seconds, cold path not reverified. Fixed missing catalogue row and title crossing sentences. After warm-up a real Chrome journey passed via node --import tsx apps/studio/scripts/live-studio.ts with Studio running. Juniper Bakery preserved both INR prices and the purple exclusion in the brief. Shortlist and removal worked offline. One call, 315 input tokens, 310 output, 30.551 seconds model, 35.453 seconds total. Unrequested filtering and dynamic pricing suggestions remained pending. One demo, no 4B accuracy benchmark. Refresh the Studio page after starting Ollama.

# IntentOS implementation status

Current Windows audit and remaining work are in [the checkpoint](WHATS_DONE_AND_LEFT.md), [audit](ARCHITECTURE.md) and [limitations](KNOWN_LIMITATIONS.md). The following original status is retained as historical evidence only.

## Windows verification

Root workspace tests passed 311 cases with 7 skips. Separate Worker suite passed 98. Chrome passed 55 across renderer, practice and Studio in separate successful suite runs. Type checks, build and Worker dry-run completed. No real cloud inference or deployment. Actual CPU Qwen3-0.6B results are in BENCHMARKS.md and are separate from mocked Studio clients. The production Ollama installation was unavailable.

## Previous implementation status

Spec: [docs/spec/IntentOS_Fable.md](docs/spec/IntentOS_Fable.md). The companion `IntentOS_Research.md` was not supplied, and the spec says it can be executed from its own file.

Legend:
- **DONE** means verified by a check that actually ran.
- **PARTIAL** means it works, with a named gap.
- **BLOCKED** names the external dependency that is missing.

## By spec section

| Section | Item | Status | Evidence |
|---|---|---|---|
| 1 | No celebrity likeness in IntentOS | DONE | No likeness under `packages/` or `apps/`. The refiner's sticker is separate (see DISCLOSURE.md). |
| 1 | Local place to record one real user | DONE | Studio "Real user record" panel, consent-gated, tested in `apps/studio/test/release.test.ts` |
| 1 | A real user's request, feedback and change collected | NOT DONE | Needs a real person at the event. Nothing is invented. |
| 1A | Single Worker: assets, API, Workers AI, SQLite Durable Object | DONE | Live at https://intentos.piyushnitagartala.workers.dev/playtest/. Receipt: `apps/edge/docs/LIVE_RECEIPT.md` |
| 1A | Endpoints, owner and guest credentials, QR, fragment token, expiry alarm | DONE | 40 Worker tests (`npm run edge:test`) and the live journey |
| 1A | bge-m3 anchors from real inference, keyword baseline eval per language | DONE | `apps/edge/src/shared/anchors.v1.json`, `apps/edge/docs/EVAL.md` |
| 1A | Constrained patch search, evidence levels, approve, undo, A/B, export | DONE | Worker tests and the live journey. The A/B view was only checked with probe events. |
| 1A | Hibernation under real Cloudflare eviction | PARTIAL | Tested with the harness's `evictDurableObject` only |
| 2, 2A | Capability registry, planner, consent, receipts, DAG cache | DONE | `packages/broker` tests, including routing acceptance 1, 3, 4, 5 and 6 |
| 2A | Stitch connected UI variants | BLOCKED | No `STITCH_API_KEY`, and its price is unknown, so it is blocked under the ₹0 cap. Fixture tests only. |
| 3 | Workspace scripts (doctor, dev, build, start, typecheck, test, test:e2e, bench) | DONE | Root `package.json` |
| 3 | `lint` script | NOT DONE | No linter configured. Typecheck and impeccable cover part of it. |
| 4 | Design language, 44 px targets, 360, 768 and 1440 widths, axe | DONE | Studio and renderer browser suites; screenshots in `docs/screenshots/` |
| 5 | Qwen brief with schema, repair, manual fallback, preference model | DONE | `apps/studio/results/qwen-live-*.json`, 68 studio unit tests |
| 5 | Zero-model tweaks with a request counter | DONE | Studio e2e (20 slider changes, counter unchanged) |
| 6 | MCP stdio server and client, impeccable offline, design.md lint | DONE | `packages/broker/test/{mcp,impeccable,design}.test.ts` |
| 6 | rtk and caveman | NOT DONE | Listed in `packages/broker/ROADMAP.md` |
| 6 | Three.js practice scene, GLB export and reload, 2D fallback | DONE | `packages/practice` (17 unit and 10 browser tests) |
| 7 | Skills registry with vendored pstack (MIT), context inspector | DONE | `packages/broker/vendor/pstack`, studio "How this was built" |
| 7 | Studio sends selected context to Qwen | PARTIAL | The inspector shows what would be supplied; the brief call does not use it yet |
| 7 | Handoff ZIP file list | DONE | Studio e2e extracts the ZIP and opens it offline |
| 8 | Loopback only, Host and Origin checks, CSRF cookie, sandboxed preview, CSP | DONE | Studio security tests; no token in the ZIP, logs or `dist/ui` |
| 9A | Paired benchmark | DONE (re-run: IntentOS passes more, still slower per pair) | `apps/bench/docs/RESULTS.md`, `apps/bench/results/bench-2026-12-20T05-04-04-623Z.json` (earlier: `bench-2026-12-19T12-13-41-706Z.json`) |
| 9B | Live edit challenge | DONE | `apps/studio/results/9b-live-edit-*.json` (one run, a demo only) |
| 9 | Energy, carbon and water readings | BLOCKED | No sensor without sudo (`powermetrics`). The report shows "Unavailable". |
| 10 | Release tests | DONE | See each package's test suite |
| 11 | Handoff files: README, THIRD_PARTY, DISCLOSURE, .env.example, demo guide, recorded run | DONE | Repo root, `docs/DEMO.md`, `apps/studio/examples/recorded-run/` |
| Extra | Gemini engine in the refiner, through AI Gateway when configured | PARTIAL | `worker/src/gemini.ts`, 3 tests in `worker/test/gemini.test.ts` (request shape, schema-drop retry, fallback). Not yet called live: no Gemini key is set. |
| Extra | ElevenLabs Scribe and TTS, with Whisper and Aura-2 fallback | PARTIAL | `worker/src/audio.ts`, 5 tests in `worker/test/audio.test.ts`. Not yet called live: no ElevenLabs key is set. |
| Extra | Voice for blind users: Control M, earcons, auto-stop on silence, spoken read-back, Escape to stop | PARTIAL | Same browser check (Control M, "Heard:" announcement, read-aloud and Escape, axe with no serious issues). Silence auto-stop is not verified: Chrome's fake mic plays a continuous tone. |

## Not verified
- Firefox, Safari, Windows and a physical phone. Phone views were checked with Chrome at 360 px.
- The studio on a machine other than this Apple M5.

## Environment (checked 2026-12-19)
- macOS on Apple M5 with 16 GB. Node 26.13.0, npm 11.20.0, Ollama 0.40.24 with `qwen3.5:4b` (digest 7f3251fa6878), ffmpeg 9.1.
- Headless Chrome 159 here closes itself after about 30 s, so longer browser checks run headed.
- Playwright viewport emulation does not reach sandboxed srcdoc iframes here. Iframe measurements use `viewport: null`.
- Workers AI is on the free plan: 10,000 neurons a day, shared with the refiner.

## Log
- 2026-12-19: contracts written and tested.
- 2026-12-19: four build agents started in parallel (renderer, edge, studio, broker) against the committed contracts. Each owns one directory; installs are serialised by a lock.
- 2026-12-19: user asked for everything to live in the existing `intentos` repo. Plan: finish here, then merge with history next to `worker/` and `web/`, and mount Playtest in the existing Worker.
- 2026-12-19: renderer landed. Orchestrator re-ran typecheck and 43 unit tests and reviewed screenshots of scoreboard, newspaper, poster and shelf.
- 2026-12-19: broker landed. Orchestrator re-ran typecheck and tests. The MCP stdio round trip, ffmpeg trim, design.md lint and offline impeccable detection run for real. The contract gained `ui.variants`, `game.physics` and `importArtifact`.
- 2026-12-19: playtest runtime now emits `task_start` at ready and after reset, so search time before the first tap is measured.
- 2026-12-19: Playtest landed. Orchestrator re-ran typecheck and 40 Worker tests and reviewed host diagnosis, patch and guest note screenshots. bge-m3 eval on 52 held-out notes: 12 correct, 2 wrong, 38 abstained; keyword baseline 13 / 7 / 32. Full table in `apps/edge/docs/EVAL.md`. Remote AI used about 2.01 neurons in total, read from the binding's `meta.neurons`.
- 2026-12-19: practice scene landed. The court width was corrected from 606 to the regulation 610 cm (singles 518 cm with the 46 cm inset), and the renderer, edge and practice suites were re-run green.
- 2026-12-19: merged into the existing `intentos` repo with full history. Playtest is mounted via `handlePlaytest()` in `worker/src/index.ts`, and `PlaytestRoom` is a SQLite Durable Object (migration v1). The old refiner routes are unchanged (89 + 4 worker tests). Deployed version b07bd2d9. The live journey against workers.dev passed in 26 s; bge-m3 reported 0.0258 neurons for 2 notes. The operator code is a Cloudflare secret, kept locally in the gitignored `.env`.
- 2026-12-19: the studio's release items landed: user record, context inspector, preference order, recorded run, a Playtest link, and release tests (68 unit, 11 browser). The share-file mismatch between the studio and Playtest was fixed and deployed. Poster word splitting and tiny text were fixed; impeccable findings on a test export went from 22 to 0.
- 2026-12-19: benchmark ran live (55 runs, 35.2 min). IntentOS passed fewer warm runs (10 vs 12 of 15) and was slower in 6 of 10 comparable pairs. Defects it found are fixed: 'March' fuzzy-matched 'match' (studio), advisory impeccable findings at exit 0 read as a detector failure (broker), and masking grew JSON observations (broker). The benchmark has not been re-run since these fixes.
- 2026-12-20: benchmark re-run after the fixes (65 runs, 46.6 min). Warm passes baseline 11, IntentOS 12 of 15; cold 6 vs 9 of 10. Median paired wall difference +7.3 s for IntentOS (11 comparable pairs). No IntentOS run dropped the club-event schedule. Run 046 was cut off by clamshell sleep and is flagged in RESULTS.md. Browser suites green (31 renderer, 10 practice, 11 studio) and the live Playtest journey passed against workers.dev in 32.6 s.
- 2026-12-20: Gemini engine, ElevenLabs voice, AI Gateway routing, a camera panel (MediaPipe gesture shortcuts plus confirm-first Gemini sign reading) and voice changes for blind users (Control M, earcons, silence auto-stop, read-back). 106 worker tests pass. The browser check passed 12/12 against the mock. No provider key is set, so none of the new providers has been called live.
- 2026-12-20: the camera panel and Gemini sign reading were removed at the user's request (UI, `/api/sign`, its tests, styles and docs).

