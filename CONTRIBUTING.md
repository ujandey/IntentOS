# Contributing to IntentOS

Thanks for helping. Keep changes small and honest.

## Set up

```sh
git clone https://github.com/ujandey/IntentOS.git && cd IntentOS
npm ci && npm --prefix web ci && npm --prefix worker ci
npm --prefix web run dev:mock      # refiner UI with a mock API, no Cloudflare account needed
```

## Before you open a pull request

```sh
npm run typecheck && npm test
npm --prefix worker test && npm --prefix worker run typecheck
npm --prefix web run build && npm --prefix web test
```

## Rules

- One feature or fix per pull request, with small commits and one-line messages.
- Never commit secrets (`.env`, `.dev.vars`), model weights or `node_modules`.
- Never invent results, users or numbers. Keep negative results in the write-ups.
- Accessibility is a feature here: keyboard access, visible focus, reduced motion, and nothing that needs sound or speech alone.
- New third-party code or models go in `THIRD_PARTY.md` with their licence.
- Who owns which folder is in `TEAM_WORK_SPLIT.md`. Ask the owner before changing their files.

## Reporting a problem

Open a GitHub issue with what you did, what you expected, what happened, and your browser and device.

By contributing you agree that your work is released under the [MIT licence](LICENSE).
