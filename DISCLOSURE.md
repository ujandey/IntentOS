# Disclosure

## Timing
HackDay TIU's public rules say project work happens between 12:00 and 16:00 on 20 December 2026, in a repository created after 12:00. Every commit in this repository is dated 19 December 2026, before the event. This is preparation and rehearsal. It is not an event-time submission.

## What came first
- **Voice prompt refiner.** `web/`, `worker/`, `finetune/`, `supabase/`, `shared/` and `docs/SPEC.md`, `docs/NOVELTY.md` and `docs/EVAL.md` were built first. That covers the refiner, its fine-tuned local model and its leaderboard.
- **IntentOS.** `packages/`, `apps/` and `docs/spec/` were built next, in a separate local repository. They were then merged here with their full history, on 19 December 2026.
- **Merge changes to existing files.** These are limited to:
  - `worker/src/index.ts` and `worker/src/env.ts`, which mount Playtest in the same Worker
  - `worker/wrangler.jsonc`, which adds the Durable Object binding and migration
  - `worker/package.json`, `worker/tsconfig.json` and the new worker tests
  - `.gitignore`

## Real people and data
- No user interviews, testimonials or feedback in this repository are invented.
- All sample fixtures, prices and match times are marked as sample data in the UI.
- The studio has a local place to record one real user's request and consented feedback. Nothing is recorded there by default.
- The venue has not endorsed this project.

## Likeness
- The xQc sticker (`web/public/xqc.png`) belongs to the refiner only. It uses a photo shared with his permission.
- The IntentOS studio, renderer, practice scene and Playtest contain no celebrity likeness, clips or unlicensed media.

## AI use
- Claude Code wrote the code, tests and docs, under the operator's direction and review.
- Claude Fable 5.2 orchestrated and reviewed the work. Claude Opus 5.5 subagents built individual packages against shared typed contracts.
- At runtime the app uses:
  - local Qwen (`qwen3.5:4b` through Ollama, and a LoRA fine-tuned Qwen3-4B for the refiner)
  - Workers AI models: Qwen 3.8 27B, Whisper, Aura-2 and bge-m3

## Open-source use
See `THIRD_PARTY.md`. Each entry lists its source, version, licence and purpose.

