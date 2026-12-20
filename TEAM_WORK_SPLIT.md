# IntentOS: who pushes what

Target repo: https://github.com/ujandey/IntentOS (empty as of 2026-12-20, no commits, no default branch).
Source of truth: Piyush's laptop, `~/Desktop/Projects/intentos`, which matches https://github.com/piyushraj44/intentos at commit `035424d`.

Piyush pushes the base to `main`; Srijan and Ujan each open one pull request. Every tracked file (628) belongs to exactly one person, so the PRs cannot conflict.

| Person | Branch | Area | Files | Merge order |
|---|---|---|---|---|
| Piyush | `main` (first commits, the repo was empty) | Root config, contracts, broker, refiner Worker, Studio server, docs, deploy | 244 + 2 new | 1st |
| Srijan | `srijan/models-playtest` | Mathematical models, retrieval, evals, fine-tune, benchmark, Playtest backend | 252 | 2nd |
| Ujan | `ujan/frontend` | All frontend: Studio UI, Playtest UI, renderer, 3D practice scene | 79 (web/ already pushed) | 3rd |

The repo only installs and builds once all three parts are on `main`, because `package-lock.json` lists every workspace. Run your tests in the full source copy before you push, not in the new repo.

## What is on the laptop but not on GitHub

| Item | Size | What to do | Owner |
|---|---|---|---|
| `worker/wrangler.app.jsonc` | 1 KB | Push. It is the live-AI Worker config (`intentos-app`, `AI_MODE=live`). | Piyush |
| `TEAM_WORK_SPLIT.md` (this file) | small | Push. | Piyush |
| `.env`, `worker/.dev.vars` | small | Never push. They hold the Supabase keys and the Playtest operator code. | Piyush keeps them |
| `finetune/adapters-best/` | 56 MB | Do not commit. Piyush sends it to Srijan, who attaches it to a GitHub Release. | Piyush to Srijan |
| `finetune/adapters/` | 392 MB | Do not push. Training checkpoints, superseded by `adapters-best`. | nobody |
| `~/intentos-ft/models/qwen3-4b-4bit` | 2.1 GB | Do not push. Base model, downloadable again. | nobody |
| `~/Desktop/Projects/intentos-os` | | Do not push. Old staging copy, already merged. | nobody |
| `~/Desktop/Projects/intentos-notes/INTENTOS.md` | 10 KB | Differs from `docs/SPEC.md`. Piyush decides whether it replaces it. | Piyush |
| `node_modules/`, `dist/`, `.wrangler/`, `test-results/` | | Never push. Already in `.gitignore`. | nobody |

Everything else on the laptop is already in the old repo.

## Setup, the same for all three

```bash
# 1. Full source copy, used for running tests and as the copy source
git clone https://github.com/piyushraj44/intentos.git intentos-src
cd intentos-src && git checkout 035424d
npm ci && npm --prefix web ci && npm --prefix worker ci
cd ..

# 2. The new repo
git clone https://github.com/ujandey/IntentOS.git IntentOS
cd IntentOS
```

Piyush uses `~/Desktop/Projects/intentos` as `intentos-src` and `~/Desktop/Projects/intentos-ujan` as `IntentOS`.

Each person then runs their own copy block below from inside `IntentOS`. The block copies only that person's paths from `../intentos-src`.

Rules:
- Do not add or edit a file outside your list. If you need a change in someone else's file, ask them.
- Only Piyush touches `package.json`, `package-lock.json`, `.gitignore` and `tsconfig.base.json` at the root.
- Commit in small pieces, one folder or feature per commit, one-line messages.
- Never commit `.env`, `.dev.vars`, keys, model weights or `node_modules`.

---

## Piyush: core, backend, deploy (pushed straight to `main` first)

### Push

| Path | What it is |
|---|---|
| `package.json`, `package-lock.json`, `tsconfig.base.json`, `.gitignore`, `.gitattributes`, `.env.example` | Workspace root |
| `README.md`, `ARCHITECTURE.md`, `CODEX_FIRST.md`, `DEMO_GUIDE.md`, `DISCLOSURE.md`, `HANDOVER.md`, `IMPLEMENTATION_STATUS.md`, `KNOWN_LIMITATIONS.md`, `WHATS_DONE_AND_LEFT.md`, `THIRD_PARTY.md`, `TEAM_WORK_SPLIT.md` | Root documents |
| `packages/contracts/` | Shared types: brief, sitespec, patch, events, broker and renderer API |
| `packages/broker/` | Capability registry, planner, DAG cache, MCP server and client, adapters, skills, vendored pstack |
| `worker/` (all of it, plus the new `wrangler.app.jsonc`) | Refiner Worker: refine, intent, Gemini, ElevenLabs audio, guards, tokens, Supabase store, Playtest mount, 15 test files |
| `shared/` except the three `retrieval*` files | `advisor.ts`, `contract.ts`, `jsonEnvelope.ts`, `openTerms.ts`, `translation.ts`, generated glossary and terms, `tailor/` |
| `apps/studio/` except `src/ui/`, `e2e/`, `playwright.config.ts`, `vite.config.ts` | Fastify Studio server, intent pipeline, shared logic, scripts, unit tests, recorded run, results |
| `supabase/schema.sql` | Leaderboard table |
| `scripts/merge-third-party.mjs` | Notices merge |
| `docs/SPEC.md`, `docs/spec/`, `docs/DEMO.md`, `docs/NOVELTY.md`, `docs/TAILOR.md` | Spec and guides |
| `demo/intentos-demo.mp4`, `fixtures/` | Demo video, refiner fixtures |

```bash
git checkout -b main
SRC=../intentos-src
git -C $SRC ls-files -- \
  .env.example .gitattributes .gitignore package.json package-lock.json tsconfig.base.json \
  README.md ARCHITECTURE.md CODEX_FIRST.md DEMO_GUIDE.md DISCLOSURE.md HANDOVER.md \
  IMPLEMENTATION_STATUS.md KNOWN_LIMITATIONS.md WHATS_DONE_AND_LEFT.md THIRD_PARTY.md \
  packages/contracts packages/broker worker \
  shared ':!shared/retrieval.ts' ':!shared/retrievalData.json' ':!shared/retrievalLocal.ts' \
  apps/studio ':!apps/studio/src/ui' ':!apps/studio/e2e' \
  ':!apps/studio/playwright.config.ts' ':!apps/studio/vite.config.ts' \
  supabase scripts/merge-third-party.mjs \
  docs/SPEC.md docs/spec docs/DEMO.md docs/NOVELTY.md docs/TAILOR.md demo fixtures \
  | rsync -a --files-from=- $SRC/ ./
cp $SRC/worker/wrangler.app.jsonc worker/
cp $SRC/TEAM_WORK_SPLIT.md .
```

### Check before pushing (run in `intentos-src`)

```bash
npm run typecheck
npm test -w packages/contracts && npm test -w packages/broker && npm test -w apps/studio
npm --prefix worker test && npm --prefix worker run typecheck
```

### Work left

1. Push to `main` first, since the repo is empty and the other two branch from it.
2. Decide which Worker config ships: `wrangler.jsonc` (`intentos`, fixture AI, the current live URL) or `wrangler.app.jsonc` (`intentos-app`, live Workers AI). Delete the other or document both in `README.md`.
3. Update `README.md`, `HANDOVER.md` and `DISCLOSURE.md` to point at `ujandey/IntentOS` and name the three contributors.
4. Set the Cloudflare secrets (see Deploy).
5. Make one live call each to Gemini and ElevenLabs once the keys are set. Both are tested against mocks only.
6. Add a `lint` script at the root. None exists.
7. Send `finetune/adapters-best/` to Srijan.
8. Run the final deploy after all three parts are on `main`.

---

## Srijan: mathematical models, evals, Playtest backend (`srijan/models-playtest`, merge second)

### Push

| Path | What it is |
|---|---|
| `apps/edge/` except `src/web/` and `vite.config.ts` | Playtest backend: `src/worker/` (room Durable Object, bge-m3 embedding, security, CSP), `src/shared/` (classify, diagnosis, evidence levels, keyword baseline, constrained patch search, taxonomy, anchors), scripts, fixtures, tests, `wrangler.jsonc`, `docs/EVAL.md`, `docs/LIVE_RECEIPT.md` |
| `apps/bench/` | Paired benchmark: arms, gates, ablation, aggregate, report, and 127 result files |
| `eval/` | Frozen 210-request diagnostic: rules, lexical, hybrid, model runs, `model.py`, `run.mjs` |
| `research/` | Retrieval training and evaluation, references, `RETRIEVAL.md`, `SECURITY_EDGE.md`, `SOURCES.md` |
| `finetune/` (tracked files only) | LoRA config, dataset builder, seeds, train, valid and test data, results, `serve.sh` |
| `scripts/retrieval_dense.py`, `retrieval_index.py`, `retrieval_probe.py`, `retrieval_test.mjs` | Retrieval index and probes |
| `shared/retrieval.ts`, `shared/retrievalData.json`, `shared/retrievalLocal.ts` | Lexical and dense retrieval with fusion |
| `packages/practice/src/sim.ts`, `packages/practice/src/physics-adapter.ts`, `packages/practice/test/sim.test.ts` | Shuttle physics simulation |
| `BENCHMARKS.md`, `RESEARCH.md`, `docs/EVAL.md` | Results write-ups |

```bash
git checkout main && git pull && git checkout -b srijan/models-playtest
SRC=../intentos-src
git -C $SRC ls-files -- \
  apps/edge ':!apps/edge/src/web' ':!apps/edge/vite.config.ts' \
  apps/bench eval research finetune \
  scripts/retrieval_dense.py scripts/retrieval_index.py scripts/retrieval_probe.py scripts/retrieval_test.mjs \
  shared/retrieval.ts shared/retrievalData.json shared/retrievalLocal.ts \
  packages/practice/src/sim.ts packages/practice/src/physics-adapter.ts packages/practice/test/sim.test.ts \
  BENCHMARKS.md RESEARCH.md docs/EVAL.md \
  | rsync -a --files-from=- $SRC/ ./
```

### Check before pushing (run in `intentos-src`)

```bash
npm run edge:test            # Playtest Worker tests
npm test -w apps/bench
npm test -w packages/practice
node scripts/retrieval_test.mjs
```

### Work left

1. Retrieval recall is the main open problem: the offline hybrid finds 23 of 168 concepts (13.7% recall, 54.8% precision), no better than the baseline, and Bengali is the weakest. Build a fresh human-labelled split, keep it out of the training data, and report the new numbers in `BENCHMARKS.md`, including if they do not improve.
2. Benchmark: `club-event` fails in both arms because Qwen picks `#2c3e50` for ink and the "no blue" gate rejects it. Try a palette constraint in the brief and measure it.
3. Benchmark: IntentOS is slower per pair (median +7.3 s). Test skipping the Qwen brief when the request is already specific. Record the result either way.
4. One baseline call reported 1800 output tokens for 413 bytes of content. Reproduce it from the saved prompt in the results JSON and explain it.
5. Playtest hibernation is only tested with the harness. Check it on the deployed Worker after the final deploy and update `apps/edge/docs/LIVE_RECEIPT.md`.
6. Attach `finetune/adapters-best/` (from Piyush) to a GitHub Release and link it in `finetune/RESULTS.md`.
7. After the final deploy, run `PLAYTEST_URL=<deployed url> npm run edge:e2e` and record the result.

---

## Ujan: all frontend (`ujan/frontend`, merge third)

### Push

| Path | What it is |
|---|---|
| ~~`web/`~~ | **Already pushed by Piyush** (refiner app with the infinite canvas redesign). Do not copy it again; pull `main` and change it in place. |
| `apps/studio/src/ui/` | Studio React UI: Composer, Directions, LightStudy, Panels, Preview, Recorded, Workspace, `useStudio.ts`, styles |
| `apps/studio/e2e/`, `apps/studio/playwright.config.ts`, `apps/studio/vite.config.ts` | Studio browser tests and UI build config |
| `apps/edge/src/web/`, `apps/edge/vite.config.ts` | Playtest host and guest pages: `index.html`, `join.html`, `host.ts`, `guest.ts`, `common.ts`, styles |
| `packages/renderer/` | Site renderer: shop, tournament and content layouts, CSS, fonts, icons, court art, in-page runtime, browser tests |
| `packages/practice/` except `src/sim.ts`, `src/physics-adapter.ts`, `test/sim.test.ts` | Three.js practice scene, 2D fallback, GLB export, browser tests |
| `docs/screenshots/` | 11 screenshots |

```bash
git checkout main && git pull && git checkout -b ujan/frontend
SRC=../intentos-src
git -C $SRC ls-files -- \
  apps/studio/src/ui apps/studio/e2e apps/studio/playwright.config.ts apps/studio/vite.config.ts \
  apps/edge/src/web apps/edge/vite.config.ts \
  packages/renderer \
  packages/practice ':!packages/practice/src/sim.ts' ':!packages/practice/src/physics-adapter.ts' \
  ':!packages/practice/test/sim.test.ts' \
  docs/screenshots \
  | rsync -a --files-from=- $SRC/ ./
```

### Check before pushing (run in `intentos-src`)

```bash
npm --prefix web run build          # refiner app (already on main; check it still builds)
npm run build                       # Studio UI and Playtest pages
npm test -w packages/renderer
npm run test:e2e                    # renderer, practice and Studio in Chrome
```

Headless Chrome on Piyush's machine dies after about 30 s. If the same happens, run Playwright headed.

### Work left

1. Check the three UIs in Firefox, Safari and on a real phone. Only Chrome has been tested, with phone views emulated at 360 px.
2. Verify silence auto-stop in the refiner's voice mode with a real microphone. The automated check could not cover it.
3. Translate the remaining Manual mode controls and tool explanations for Hindi and Bengali. Only shop purpose labels are localized today.
4. Replace the 11 screenshots in `docs/screenshots/` if any UI changes.
5. If renderer output changes: `npm run build:runtime -w packages/renderer`, then tell Srijan to rebuild `apps/edge` (CSP hash) and Piyush to re-record `apps/studio/examples/recorded-run/`.
6. After the final deploy, open `/` and `/playtest/` on the deployed URL at 360, 768 and 1440 px and confirm the result in the PR.

---

## Final step: deploy to Cloudflare (Piyush, after all three parts are on `main`)

```bash
git checkout main && git pull
npm ci && npm --prefix web ci && npm --prefix worker ci
npm run typecheck && npm test && npm --prefix worker test
npm run edge:dry-run                      # builds web + Playtest, wrangler dry run

cd worker
npx wrangler secret put OPERATOR_CODE         # required for Playtest rooms
npx wrangler secret put SUPABASE_URL          # leaderboard
npx wrangler secret put SUPABASE_SERVICE_KEY
# optional: GEMINI_API_KEY, ELEVENLABS_API_KEY, CF_ACCOUNT_ID, AI_GATEWAY_ID, AI_GATEWAY_TOKEN
cd ..

npm run edge:deploy                       # deploys worker/wrangler.jsonc as "intentos"
# or, for the live-AI config:
# npm --prefix worker run build:web && (cd worker && npx wrangler deploy -c wrangler.app.jsonc)
```

A new Worker name needs its secrets set again with `-c wrangler.app.jsonc`. Run `supabase/schema.sql` once on the Supabase project if it is a new one.

Done means:
- [ ] All three parts on `main` of `ujandey/IntentOS`
- [ ] `npm ci`, `npm run typecheck`, `npm test` and `npm --prefix worker test` pass on a fresh clone
- [ ] `npm run edge:dry-run` completes
- [ ] Worker deployed, `/` and `/playtest/` load on the deployed URL
- [ ] `npm run edge:e2e` passes against the deployed URL (Srijan)
- [ ] No secrets, weights or `node_modules` in the repo

