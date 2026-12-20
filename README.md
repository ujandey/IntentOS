# Intentos

**Creativity shouldn't be pay-to-win.** Intentos turns how people actually talk into things that work, and checks the result with real people. It runs on free tiers and on your own laptop.

It has two parts that share one repo and one Cloudflare Worker:

1. **IntentOS studio and Playtest.** Describe a site in your own words, in English, Hinglish, typos or voice. The studio shows three genuinely different designs with your content. You mix and tweak them with zero model calls and download a working site that runs offline. Then you hand it to a stranger's phone on Cloudflare to see whether they can actually use it.
2. **Voice prompt refiner.** It turns a rambling spoken request into a prompt a coding agent can act on, with an exact quote behind every requirement.

| What | Where |
|---|---|
| Playtest, live on Cloudflare | https://intentos.piyushnitagartala.workers.dev/playtest/ |
| Voice prompt refiner, live | https://intentos.piyushnitagartala.workers.dev |
| Studio | Runs on your machine at http://127.0.0.1:5310 (see below) |
| 90-second demo guide | [docs/DEMO.md](docs/DEMO.md) |
| What is done, partial or blocked | [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) |
| Spec it was built from | [docs/spec/IntentOS_Fable.md](docs/spec/IntentOS_Fable.md) |

## Highlights

- **A working website, live now:** https://intentos.piyushnitagartala.workers.dev (refiner) and [/playtest/](https://intentos.piyushnitagartala.workers.dev/playtest/).
- **Cloudflare end to end:** one Worker serves the app and API, a Durable Object runs each Playtest room, a rate-limit binding guards the API, and AI Gateway can front the model calls.
- **Workers AI:** Qwen 3.8 27B for intent, Whisper for speech to text, Aura-2 for speech, bge-m3 for sorting Playtest notes.
- **Gemini:** `gemini-3.5-flash-lite` as a selectable engine, with strict JSON output.
- **Supabase** stores the leaderboard. A rules-only engine works with no model at all.

## Who it is for

- **People who cannot see the screen well:** hands-free voice with start and stop tones, spoken results and announced status.
- **People who cannot speak:** Sign to type reads Indian Sign Language fingerspelling from the camera, on the device. No video is uploaded. See [sign-language-opencv/](sign-language-opencv/).
- **People who do not write "prompt English":** English, Hindi and Hinglish input, typos included.
- **People without money for AI tools:** everything runs on free tiers or your own laptop.

## Install

Needs Node 22.12 or newer and a free Cloudflare account.

```sh
git clone https://github.com/ujandey/IntentOS.git && cd IntentOS
npm ci && npm --prefix web ci && npm --prefix worker ci
npm --prefix web run dev:mock                 # try the UI locally, no account needed
(cd worker && npx wrangler login && npx wrangler secret put GEMINI_API_KEY)   # optional: Gemini
npm run edge:deploy                           # build and deploy to Cloudflare
```

More detail: [Run the studio](#run-the-studio), [Deploy on free tiers](#deploy-on-free-tiers). To help out, read [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). Third-party parts keep their own licences, listed in [THIRD_PARTY.md](THIRD_PARTY.md); the sign-language model weights are GPL-3.0.

## The website

Live at https://intentos.piyushnitagartala.workers.dev. Screenshots taken from the live site on 20 Dec 2026.

![Home: say it badly, hand over a spec](docs/screenshots/site-home.png)

| | |
|---|---|
| ![Three live look previews for a tea shop request](docs/screenshots/site-looks.png) | ![The whole result on the infinite canvas](docs/screenshots/site-canvas.png) |
| Three live look previews, cut for the request | Prompt, intent report and kit on one canvas |
| ![Sign to type: Indian Sign Language camera input](docs/screenshots/site-sign.png) | ![Leaderboard](docs/screenshots/site-leaderboard.png) |
| Sign to type, for people who cannot speak | Leaderboard, stored in Supabase |

![Start screen](docs/screenshots/site-entry.png)

## IntentOS in one minute

![Three directions from one sentence](docs/screenshots/studio-1440-directions.png)

1. **Say what you want.** "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple." A local Qwen model (`qwen3.5:4b` through Ollama) turns that into an editable two-line brief. With no model installed, keyword rules do it, and the brief is labelled manual.
2. **Pick from three directions.** For a tournament these are a fixture poster, a newspaper sports section and a stadium scoreboard. They differ in structure, not just colour. "No purple" is enforced with a hue check on every colour token.
3. **Tweak without a model.** Sliders for type size, spacing, motion, colours and button size redraw on the device. A counter shows the actual number of model requests. "You ruined the spacing, undo just that" undoes only spacing and keeps later title edits.
4. **Test it.** The preview reports the real interaction through the shared reducer. Download a ZIP that contains:
   - a standalone `index.html` that works offline
   - `DESIGN.md`, `tokens.json`, `AGENTS.md`, `TASKS.md` and `BAN.md`
   - `checks.json`, with real results from impeccable and Google's design.md linter
   - a receipt of what ran, what it cost and what left the device
5. **Ask a stranger.** "Can someone try this?" exports a reviewed file. Upload it to Playtest and scan the QR code with a phone. The tester tries one task and can say what confused them in any language. Then:
   - Workers AI (`bge-m3`) sorts the note, or abstains and asks the host.
   - Playtest proposes the smallest safe change and shows the evidence.
   - The host approves it, and the phone updates live. Undo is one click.

![Playtest host diagnosis](docs/screenshots/live-08-host-diagnosis.png)

## Measured, not claimed

Every number here comes from a saved run. The file is named next to each one.

| What | Result | Source |
|---|---|---|
| Local Qwen brief, 5 requests (tournament, Hinglish, Mira Tea, pottery club, video) | All 5 valid first try, with no repair. Total time 4.6 to 6.3 s each. | `apps/studio/results/qwen-live-2026-12-19T11-38-33-699Z.json` |
| The same 3 edits by controls vs by model | Controls: 0 model requests, 11 ms. Model: 3 requests, 1930 ms. Both ₹0, so the percentage saving is N/A. | `apps/studio/results/9b-live-edit-2026-12-19T11-35-41-357Z.json` |
| Playtest note classifier, 52 held-out notes (English, Bengali, Hinglish) | bge-m3: 12 correct, 2 wrong, 38 abstained. Keyword baseline: 13 correct, 7 wrong, 32 abstained. | `apps/edge/docs/EVAL.md` |
| Live Playtest journey on workers.dev | Passed in 26 s. 1 Workers AI call for 2 notes, 0.0258 neurons reported. | `apps/edge/docs/LIVE_RECEIPT.md` |
| Paired benchmark (spec section 9A): direct prompt vs IntentOS planning, 5 fixtures, qwen3.5:4b | **Mixed. More passes, still slower.** Re-run 2026-12-20 after three fixes. Warm passes: baseline 11 of 15, IntentOS 12 of 15. Cold: 6 of 10 vs 9 of 10. Median paired difference +7.3 s for IntentOS (range -6.4 to +13.7 s, 11 comparable pairs); IntentOS was slower in 8 of 11. One baseline run was cut off by the laptop sleeping and is flagged. Neither arm reliably passes club-event: the model picks the navy `#2c3e50`, which the "no blue" gate rejects. The earlier run (baseline 12, IntentOS 10 of 15) is kept. Both ₹0. Small sample, one machine. | `apps/bench/docs/RESULTS.md` |

The classifier is cautious. It is rarely wrong, but it abstains often and is weak on negations. When it abstains, it shows the host its two best guesses as a plain question.

## Run the studio

You need Node 22.12 or newer. For the model, install [Ollama](https://ollama.com) and run `ollama pull qwen3.5:4b`. That is optional, because without it the studio works in manual mode.

```sh
npm install
npm run doctor        # checks Node, Ollama, the model, ffmpeg and Chrome; installs nothing
npm run build
npm run start         # http://127.0.0.1:5310
```

The studio listens on 127.0.0.1 only. It checks Host and Origin, protects every change with a per-launch cookie, and previews sites in a sandboxed iframe with a strict CSP. Nothing leaves the machine unless you press "Speak instead" and agree. That one action sends the recording to the refiner's Whisper endpoint on Workers AI.

## Run and deploy Playtest

Playtest lives in `apps/edge` and is mounted in the refiner's Worker (`worker/src/index.ts`). It is one Worker with these parts:
- static assets
- the Worker API
- a SQLite-backed Durable Object per room, using hibernating WebSockets and a 30-minute expiry alarm
- Workers AI

See [apps/edge/SPONSOR.md](apps/edge/SPONSOR.md) for where each Cloudflare piece lives.

```sh
npm run edge:test                                   # 40 Worker integration tests, isolated storage
(cd worker && npx wrangler secret put OPERATOR_CODE)
npm run edge:deploy
PLAYTEST_URL=https://intentos.<you>.workers.dev npm run edge:e2e
```

## What is inside

| Path | What |
|---|---|
| `packages/contracts` | Shared typed contracts: SiteSpec, the interaction reducer, runtime events, typed patches, the Playtest file format |
| `packages/renderer` | Nine layouts (3 tournament, 3 shop, 3 content), with embedded OFL fonts, a procedural court SVG and a byte-stable runtime |
| `packages/broker` | Capability planner and executor. Adapters: a first-party MCP stdio server, WAV synthesis, HTML slides, FFmpeg, design.md, impeccable, and Stitch (blocked without a key). It also holds the Agent Skills registry and context budgeting. |
| `packages/practice` | Three.js badminton practice scene with GLB export and a 2D fallback |
| `apps/studio` | Fastify on loopback with a React UI: the Qwen brief, directions, tweaks, export and voice |
| `apps/edge` | Playtest: host and guest UI, the Durable Object, bge-m3 classification, patch search |
| `apps/bench` | Paired benchmark and the "Where did the resources go?" report |
| `worker/`, `web/`, `finetune/` | The voice prompt refiner |

Tests across the workspace:

| Package | Unit or integration tests | Browser tests |
|---|---|---|
| contracts | 11 | |
| renderer | 43 | 31 |
| broker | 75 (1 opt-in live Stitch test skipped) | |
| practice | 17 | 10 |
| studio | 68 | 11 |
| edge | 40 | real-Chrome journey script |
| worker | 154 | |

Run them with `npm test` and `npm run test:e2e`.

## Limits

- The studio has been tested on macOS with Apple Silicon only, in Chrome. It has not been tried in Firefox, Safari or Windows.
- The renderer covers three domains. Other requests become a flexible content page, or "Plan and files only" for video and games.
- Stitch is blocked without an API key, and its price is unknown, so it never runs under the ₹0 budget.
- Playtest events are reported by testers' browsers. The server recomputes the goal but cannot prove that a tap happened. Results from one or two testers are labelled anecdotal.
- Everything here was built before HackDay TIU as preparation. See [DISCLOSURE.md](DISCLOSURE.md).

Open-source components and licences are in [THIRD_PARTY.md](THIRD_PARTY.md).

## Voice prompt refiner

**Demo video:** [demo/intentos-demo.mp4](demo/intentos-demo.mp4)

### Who it is for

People who direct coding agents by talking instead of writing specs. That includes non-technical builders, people who think out loud, and people who think in Hindi or Hinglish but want an English prompt. The running example is the streamer xQc, whose voice prompts ("swarm it", "do the git thing", "we want Optimus Prime") are famous for burning tokens.

### What it does

1. You enter your name.
2. You hold the mic button and talk, or you type. English, Hindi and Hinglish all work.
3. Intentos returns:
   - **The prompt.** English, ready to paste into Claude Code, Cursor or any coding agent.
   - **An intent report** in four groups: what you said, what it inferred, what it suggests, and what it does not know. Every "said" and "inferred" item carries an exact quote from your transcript. The Worker drops any item whose quote is not in the transcript. A symptom such as "it crashed" never becomes a required fix. Fixes go under suggestions.
   - **One clarifying question** when something material is unclear. You answer with option A, B or C. Option D reads the question aloud with Deepgram Aura-2 and takes a spoken answer. You never type an answer.
   - **A token meter.** Tokens in your words against tokens in the prompt, plus what Intentos itself spent. All counts are estimates.
   - **An xQc counter.** Code, not the model, detects seven slang phrases and turns each into a real agent instruction. "Swarm" becomes parallel subagents. "Gauntlet loop" becomes iterate and verify against the reference. Each hit smashes a sticker on screen.
   - **A kit.** `AGENTS.review.md`, `skills.md` and `mcp.example.json` to drop into a project. No keys are generated.
   - **Website requests are tailored.** Three design directions to pick from (or match a reference photo, link or Figma file), and a phased build plan with design, motion and Playwright QA steps. The kit adds `.mcp.json`, `DESIGN-DIRECTION.md` and `setup-tools.sh`. See [docs/TAILOR.md](docs/TAILOR.md).
4. **Four engines.** Rules only runs without a model. Cloud is Qwen 3.8 27B on Workers AI. Gemini is Google's `gemini-3.5-flash-lite` by default, called through Cloudflare AI Gateway when one is configured. Local is our fine-tuned Qwen3-4B, served from a laptop through a Cloudflare Tunnel. An engine that is not available on the server cannot be picked, and the user confirms each send. If Gemini fails, Cloud answers only when the operator has enabled Workers AI, and the result says so.
5. **Hands-free voice.** Press Control M from anywhere to start or stop. Recording stops by itself about two seconds after you stop talking (you can turn this off). Short tones mark start, stop and done. The status line announces what it heard, and "Read result aloud" speaks the goal; Escape stops it. Voice uses ElevenLabs when its key is set, else Workers AI when enabled.
6. **A leaderboard** shows runs, xQc phrases and tokens saved per name.

Transcripts and prompts are not stored. Only counts are logged.

### Measured results

Measured on 36 held-out test cases: 18 English, 12 Hinglish and 6 Hindi. Full method and caveats are in [finetune/RESULTS.md](finetune/RESULTS.md).

| Metric | Stock Qwen3-4B | Fine-tuned Qwen3-4B | Qwen 3.8 27B (Cloud) |
|---|---|---|---|
| Valid output first try | 88.9% | 88.9% | 100% |
| Quote recall vs reference | 0.000 | 0.623 | 0.922 |
| xQc instructions missed | 50.0% | 21.4% | 14.3% |
| Tokens saved on long rambles (10 cases) | 39.8% | 58.3% | 47.9% |
| Prompt length vs reference (median) | 1.11x | 0.62x | 1.04x |
| Mean latency | 9.5 s | 5.8 s | 15.9 s |

- **Cloud is the default.** It is the most faithful engine.
- **Fine-tuning helped a lot.** The stock 4B produced a report the guard could not use. The fine-tuned 4B fixed that and halved the missed xQc instructions.
- **The fine-tuned 4B still drops content.** Its prompts are a median 0.62x the reference length. Some of its bigger token saving comes from leaving things out. In one live run it also read "we want Optimus Prime" as a request to build a robot.
- **Short asks get longer.** A two-word ask such as "Fix login." gains the missing pieces, so token savings come from long rambles, not short asks.

See [docs/NOVELTY.md](docs/NOVELTY.md) for an honest comparison with existing tools. The part we found nowhere else is the quote-grounded intent report.

### How it works

```
Browser (React)                    Cloudflare Worker                       Models and data
---------------                    -----------------                       ---------------
mic (MediaRecorder) --audio-----> POST /api/transcribe ----------------> Workers AI: whisper-large-v3-turbo
textarea / samples  --request---> POST /api/refine
                                    |- xQc lexicon (code)
                                    |- intent extraction, engine = cloud -> Workers AI: qwen3.8-27b
                                    |                       engine = local -> Cloudflare Tunnel -> fine-tuned Qwen3-4B (mlx-lm)
                                    |- quote guard, retry, safe fallback
                                    |- token count, kit
                                    '- log counts ---------------------> Supabase `runs`
option D            --question--> POST /api/speak --------------------> Workers AI: aura-2-en
engine switch       -------------> GET /api/engines (probes the tunnel)
leaderboard         -------------> GET /api/leaderboard ---------------> Supabase `runs`
```

One Worker serves the API and the built web app from the same origin. The browser never holds a key.

| Path | What |
|---|---|
| `web/` | Vite + React + TypeScript app, built to `web/dist` |
| `worker/` | Cloudflare Worker: refiner routes, engine and guards, plus the mounted Playtest; 154 tests |
| `shared/contract.ts` | API types used by both sides |
| `supabase/schema.sql` | `runs` table with row level security |
| `finetune/` | Training data, dataset builder, LoRA config, comparison script, results |
| `fixtures/` | Sample transcripts: two original xQc-style rants and one Hinglish request |
| `docs/` | Spec, novelty check, first engine evaluation |

### Run it locally

You need Node 22 or newer and a free Cloudflare account. Workers AI runs remotely even in local dev.

```sh
npm install          # at the repo root: the Worker imports Playtest from apps/edge
cd web && npm install && npm run build
cd ../worker && npm install && npx wrangler login
npm run dev          # http://localhost:8787
```

To work on the UI with no backend, run `npm run dev:mock` in `web/`. The mock is never part of the production build.

### Deploy on free tiers

1. **Supabase.** Create a project and run [supabase/schema.sql](supabase/schema.sql) in the SQL editor. It is safe to run twice.
2. **Cloudflare.** From `worker/`:
   ```sh
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   cd ../web && npm run build && cd ../worker
   npx wrangler deploy
   ```
3. **Local engine (optional).** On an Apple Silicon Mac, set up the model as described in [finetune/RESULTS.md](finetune/RESULTS.md), then run `finetune/serve.sh`. It starts `mlx_lm.server`, opens a Cloudflare Quick Tunnel and points the Worker at it. Press Ctrl-C to stop. The Worker then falls back to Cloud.

4. **Gemini (optional).** Get a key at aistudio.google.com, then from `worker/` run `npx wrangler secret put GEMINI_API_KEY` and deploy. That turns on the Gemini engine. Without a key, it stays switched off and says why.
5. **ElevenLabs (optional).** `npx wrangler secret put ELEVENLABS_API_KEY`. Speech then uses Scribe for transcription and ElevenLabs for read-aloud, with Whisper and Aura-2 as the fallback when ElevenLabs fails or runs out of credits. Aura-2 speaks English only, so this is what makes Hindi read-aloud sound right.
6. **Cloudflare AI Gateway (optional).** Create a gateway in the dashboard (AI > AI Gateway) and an API token with "AI Gateway Run". Then set `CF_ACCOUNT_ID`, `AI_GATEWAY_ID` and `AI_GATEWAY_TOKEN` as secrets. Gemini and ElevenLabs calls then go through the gateway, so they are logged and can be rate limited and cached there. `GET /api/engines` reports `"via": "ai-gateway"` when this is active.

To check the voice features in a real browser against the mock: `MOCK=1 npx vite --port 5341` in `web/`, then `node web/scripts/check-voice.mjs` from the repo root.

The Workers AI free allowance is 10,000 neurons a day. A Cloud refine costs about 170 neurons, so the free plan covers about 59 refines a day. Local refines cost no neurons.

### Built with

**Libraries and tools:** React 19, Vite, TypeScript, Wrangler, Vitest, `gpt-tokenizer` (cl100k), `mlx-lm` 0.32.2, `cloudflared`, Playwright (used to test the UI and record the demo; not an app dependency), ffmpeg (video conversion).

**Platforms and APIs:** Cloudflare Workers, Workers static assets, Workers AI, Cloudflare AI Gateway (optional), Cloudflare Tunnel, Google Gemini API (optional), ElevenLabs API (optional), Supabase (Postgres and PostgREST), Hugging Face (model download), browser MediaRecorder, getUserMedia, Clipboard and Audio APIs.

**Models**
- `@cf/qwen/qwen3.8-27b` on Workers AI for intent extraction (Cloud engine).
- `Qwen/Qwen3-4B-Instruct-2507`, 4-bit MLX build, with our LoRA adapter (Local engine).
- `@cf/openai/whisper-large-v3-turbo` for speech to text.
- `@cf/deepgram/aura-2-en` for text to speech.
- `gemini-3.5-flash-lite` (default, overridable) for the Gemini engine, when a key is set.
- ElevenLabs `scribe_v2` and `eleven_flash_v2_5` for speech, when a key is set.
- `@cf/google/gemma-4-26b-a4b-it` was tested as a comparison only.

**AI coding tools:** Claude Code with Claude Fable 5.2 and Claude Opus 5.5. They wrote the code, the training data and the docs, under review.

### Limits

- Token counts are estimates from a general-purpose tokenizer. Your agent may count differently.
- The question is read aloud in English only.
- The xQc lexicon is a fixed list of seven phrases.
- The Local engine needs the laptop to be on and online.
- The test set has 36 cases. It shows large gaps between models, not small ones.

### Credits

The xQc material is affectionate parody. The samples are original rants in his style, not transcripts. The sticker in `web/public/xqc.png` uses a photo of xQc shared with his permission, captioned "Your job is to execute the code. My job is to write slop prompts."
