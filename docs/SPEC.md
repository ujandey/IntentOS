# Intentos spec

Intentos turns a rambling spoken or typed request into a prompt a coding agent can act on, and shows what it understood.

## User flow

1. Entry screen asks for the user's name.
2. The user speaks (English or Hindi, including Hinglish) or types.
3. Intentos returns an intent report and a ready-to-send prompt.
4. If one thing is materially unclear, it asks one question with options A, B and C. Option D is "Speak": the question is read aloud and the user answers by voice. The user never has to type an answer.
5. The report shows the token meter and the xQc counter. Each xQc phrase smashes a sticker on screen.
6. The user copies the prompt, and can download the kit files.

## Rules the engine must hold

- The original transcript is returned unchanged.
- Every `said` and `inferred` item carries a verbatim `quote` from the transcript. Items whose quote is not a substring of the transcript are dropped.
- A symptom is never turned into a requirement for a specific fix. Fixes go in `suggested`.
- Missing facts go in `unknowns`. They are not guessed.
- The final prompt is always English, whatever the input language.
- Invalid model output fails safely: the API returns a report built from the deterministic parts and says so in `unknowns`.

## API

All routes are served by one Cloudflare Worker, which also serves the built web app. Types live in `shared/contract.ts`.

| Route | Body | Returns |
|---|---|---|
| `POST /api/transcribe` | raw audio bytes (`audio/webm` or `audio/wav`) | `TranscribeResponse` |
| `POST /api/refine` | `RefineRequest` | `IntentReport` |
| `GET /api/engines` | none | `EnginesResponse` |
| `POST /api/speak` | `SpeakRequest` | `audio/mpeg` bytes |
| `GET /api/leaderboard` | none | `LeaderboardRow[]` |

Errors return a non-2xx status with `ApiError`.

`RefineRequest.engine` is `"cloud"` (the default) or `"local"`. Any other value is a 400. `IntentReport.engine` names the engine that answered; `fellBack` is true when Local was asked for but Cloud answered.

`GET /api/engines` says whether Local is reachable. The Worker fetches the endpoint's `/v1/models` with a 2 second timeout and caches the answer for 15 seconds.

## Models

The user picks the intent engine with a switch next to Refine. The choice is kept in the browser.

| Engine | Label | Model |
|---|---|---|
| `cloud` (default) | Cloud: Qwen 3.8 27B on Workers AI | `@cf/qwen/qwen3.8-27b` (set by the `INTENT_MODEL` variable) |
| `local` | Local: fine-tuned Qwen3-4B (via Cloudflare Tunnel) | LoRA fine-tuned Qwen3-4B served by `mlx_lm.server`, reached at `INTENT_ENDPOINT_URL` |

Cloud always uses Workers AI, even when the endpoint is configured. Local calls the OpenAI-compatible endpoint (`INTENT_ENDPOINT_URL`, optional `INTENT_ENDPOINT_KEY`, `INTENT_ENDPOINT_MODEL`, `INTENT_ENDPOINT_TIMEOUT_MS`). If the endpoint is not set, fails or times out, Cloud answers and the report sets `fellBack`.

On a 36-case test set, Cloud was more faithful (quote recall 0.92 vs 0.62) but slower (15.9 s vs 5.8 s). Local is free and saved more tokens (38.8% vs 12.5%).

Speech runs on Cloudflare Workers AI:

| Job | Model |
|---|---|
| Speech to text | `@cf/openai/whisper-large-v3-turbo` |
| Text to speech | `@cf/deepgram/aura-2-en` |

The free plan allows 10,000 neurons a day, so text to speech is used only for the short clarifying question.

## xQc lexicon

Detected by code, not by the model. Matching is case-insensitive and tolerant of small variations.

| id | Phrase | What it means for a coding agent |
|---|---|---|
| `swarm` | swarm | Split the work across parallel subagents |
| `git_thing` | the git thing | Initialise a git repository and commit work in small steps |
| `not_sam_altman` | I'm not Sam Altman | The user is not technical. Make the changes yourself, do not ask the user to edit code |
| `optimus_prime` | we want Optimus Prime | Aim for the highest quality bar, not a minimal version |
| `gauntlet_loop` | gauntlet loop | Iterate against the reference and verify each pass until it matches |
| `maximum_tokens` | maximum tokens | No effort cap. Keep going until the acceptance check passes |
| `zerg` | zerg everything | Parallelise every independent task |

## Token meter

- `raw` is the token count of the transcript. `refined` is the token count of the final prompt.
- `engineIn` and `engineOut` are what Intentos itself spent, taken from the model's usage report.
- Counts for the destination agent are estimates and are labelled as such.

## Kit

`kit` is a small set of generated text files the user can drop into a project:

- `AGENTS.md` with the task rules and a "Do not" list derived from the report.
- `skills.md` naming agent skills that fit the request (for example a swarm or verification-loop skill when the lexicon fired).
- `mcp.example.json` listing MCP servers that fit, with environment variable placeholders. No keys are ever generated or stored.

## Storage (Supabase)

One table, `runs`, written by the Worker with a secret key. The browser never sees a key.

| Column | Type |
|---|---|
| `id` | uuid |
| `created_at` | timestamptz |
| `name` | text |
| `language` | text |
| `xqc_total` | int |
| `tokens_raw` | int |
| `tokens_refined` | int |
| `engine_tokens` | int |

Transcripts and prompts are not stored. If Supabase is not configured, the Worker skips logging and the leaderboard returns an empty list.

## Layout

| Path | Owner |
|---|---|
| `shared/contract.ts` | API types |
| `worker/` | Worker, engine, tests, eval script |
| `web/` | Vite + React app, built to `web/dist` |
| `supabase/schema.sql` | Table and policies |
| `fixtures/` | Sample transcripts, including two real xQc clips |
| `docs/` | Spec, novelty check, evaluation report |

