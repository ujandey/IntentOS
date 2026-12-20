# IntentOS: presentation narrative and content (draft 1)

Status: content only. No slides, no layout, no React. Written 2026-12-20 against repo HEAD `7f34f3b`.

Labels used throughout:

- **[Code]**: checked in the source code at `7f34f3b`.
- **[Measured]**: a number from a saved run in this repo. The file is named.
- **[Verified source]**: stated by the cited external page. We read it on 2026-12-20.
- **[Reported]**: an external claim we could not confirm. Say "reportedly" on stage, or leave it out.
- **[Not built]**: planned or implied, but not in the code.

---

## A. Product understanding report

### A1. What it is, in one sentence

IntentOS listens to how a person actually asks for software (rambling, slang, Hinglish, voice) and hands their coding agent a clean English prompt. It shows, with exact quotes, what the user said versus what IntentOS guessed. When the request is a website, it also silently turns the prompt into an art-directed build plan.

### A2. Who it is for

The README, the fixtures and the UI copy all point to the same people.

- **Non-technical builders who talk to coding agents** (Claude Code, Cursor, Codex) instead of writing specs. xQc is the extreme, public example.
- **People who think out loud.** Their first message mixes the real requirement with venting, symptoms and noise.
- **Hindi/Hinglish speakers** who want an English prompt. One fixture is a Hinglish college-fest request. [Code: `fixtures/hinglish-1.txt`]
- **For the website-only plan: students and small teams asking for a site** (fest pages, tournaments, shops) who would otherwise get a generic AI-template look.

### A3. What is actually implemented (the refiner, `web/` + `worker/`)

| Feature | What it really does | Evidence |
|---|---|---|
| Name gate | Asks for a display name, used for the leaderboard. | [Code] `components/Entry.tsx` |
| Voice or text input | Docked prompt bar. The Signal Orb is the mic and follows the live microphone level. Ctrl+M toggles recording, auto-stop is about 2 s after silence, and short tones mark start, stop and done. | [Code] `Composer.tsx`, `useRecorder.ts`, `audioLevel.ts`, `earcons.ts` |
| Transcription | ElevenLabs if its key is set, otherwise Workers AI Whisper. Needs the user's consent each time. | [Code] `worker/src/audio.ts`, `api.ts:46` |
| Four engines | **Rules** (no model), **Cloud** (Workers AI Qwen 3.8 27B), **Gemini** (`gemini-3.5-flash-lite`), **Local** (our fine-tuned Qwen3-4B through a Cloudflare Tunnel). An engine the server hasn't enabled cannot be picked. | [Code] `EngineSwitch.tsx`, `intent-backend.ts` |
| Consent before every send | A native confirm dialog names where the text is going and warns that charges may apply. | [Code] `web/src/api.ts:36–76` |
| Refined prompt | An English prompt ready to paste into a coding agent, with a copy button. | [Code] `PromptCard.tsx` |
| **Intent report** | Four groups: **said / inferred / suggested / unknown**. Every *said* and *inferred* item carries a verbatim quote. **The Worker drops any item whose quote is not literally in the transcript.** Symptoms ("it crashed") become constraints, and fixes go to *suggested*. | [Code] `worker/src/guards.ts`, `ReportGroups.tsx`; [Measured] `docs/EVAL.md` |
| One clarifying question | At most one. Options A/B/C, or D "Speak": the question is read aloud and the user answers by voice. The answer re-runs the refine. | [Code] `Question.tsx`; [Measured] the follow-up check in `docs/EVAL.md` |
| xQc counter | **Code, not the model,** detects 7 slang phrases (swarm, the git thing, I'm not Sam Altman, Optimus Prime, gauntlet loop, maximum tokens, zerg) and turns each into a real agent instruction. A sticker smashes on screen. | [Code] `worker/src/lexicon.ts`, `XqcCounter.tsx` |
| Token meter | Words-in vs prompt-out tokens, plus what IntentOS itself spent. Estimates (cl100k). It shows honestly when the prompt is *bigger*. | [Code] `TokenMeter.tsx`, `worker/src/tokens.ts` |
| Kit files | `AGENTS.review.md`, `skills.md`, `mcp.example.json`. Website requests add `.mcp.json`, `DESIGN-DIRECTION.md` and `setup-tools.sh`. No keys are generated. | [Code] `worker/src/kit.ts`, `Kit.tsx` |
| **Website tailor** | Detects a website request and ranks 9 hand-made design directions against the request (keyword heuristic). Shows the top 3 as a carousel with a fit %, and offers "show me others". The pick re-cuts the prompt instantly with no network. | [Code] `shared/tailor/*`, `web/src/tailor/*` |
| Reference input | Photo: colours, brightness and text are read on the device. Link: the Worker fetches it once (with consent) for title, colours and fonts. | [Code] `tailor/readImage.ts`, `worker/src/reference.ts` |
| Figma | Optional. "Let the builder do it" or "I'll do it myself" changes the setup steps in the prompt and kit. | [Code] `TailorPanel.tsx` |
| Phased build plan | Names the design and QA skills the agent should use, by phase: taste-skill, React Bits, Emil Kowalski's skills, Impeccable, Lenis, GSAP, Vanta, then a Playwright loop (open, screenshot, click through, fix, up to 5 rounds), then an Impeccable review. | [Code] `shared/tailor/catalog.ts` |
| Read result aloud | Speaks the goal. Escape stops it. | [Code] `ReadAloud.tsx` |
| Leaderboard | Opt-in, via Supabase. | [Code] `Leaderboard.tsx`, `worker/src/store.ts` |
| UI | An infinite canvas: Result, Pick a look, Prompt, Intent report, Kit and Transcript appear as frames you can move around. Gradient ASCII background. | [Code] `web/src/canvas/*`, `App.tsx` |

### A4. The other parts of the repo (exist, but not the hackathon story)

The repo also contains:
- **Studio** (`apps/studio`): a local three-direction site builder.
- **Playtest** (`apps/edge`): a stranger tests a site on their phone, and Workers AI classifies their notes.
- A **paired benchmark** (`apps/bench`).
- A **fine-tune** (`finetune/`).

The final plan is the website refiner only, so the pitch should mention these in at most one line, or not at all. The fine-tune can be used as technical credibility for the Local engine. Three products in five minutes is a lost pitch.

### A5. What happens internally (one refine)

1. The browser asks for consent, then POSTs the transcript and engine to the Worker. The server enforces the `x-intentos-provider` header, and a rate limit of 45 requests per minute applies.
2. The Worker validates the input, detects the language and runs the **xQc lexicon in code**.
3. The engine produces a JSON report and prompt using a JSON-schema response format. There is one retry. If both attempts fail, a "safe report" is shown instead of a crash.
4. **Guards:**
   - Quotes that are not substrings of the transcript are dropped.
   - Symptoms are kept out of the required fixes.
   - Any lexicon instruction missing from the prompt is appended.
5. Tokens are counted, the kit is generated, and everything is returned.
6. In the browser, if the request is a website, the tailor ranks the looks and rewrites the prompt and kit locally as the user picks, with zero extra model calls.

### A6. What makes it different (honest version, from `docs/NOVELTY.md`)

- **Real differentiator:** the quote-grounded intent report. No tool we checked separates *said / inferred / suggested / unknown* with verbatim quotes and a code check that drops ungrounded items. The closest is Augment's Prompt Enhancer, which shows its interpretation but is not quote-grounded.
- **Product differentiator:** the website tailor. The user is never asked about libraries; they pick a *look*. The agent receives a phased plan naming real design/QA tools, plus a Playwright self-check loop.
- **NOT new, do not claim it:**
  - Voice-to-prompt (Wispr Flow, Superwhisper, Aqua Voice).
  - Hinglish-to-English prompts (PromptDe does this).
  - xQc slang skills (xqcstack, xqc-mode, xqc-slop-prompts).
  - Clarifying questions (Lovable Plan mode, Cursor/Grok Build).
  - AGENTS.md generation.

### A7. What works reliably vs what is incomplete

| Works (tested) | Incomplete or unverified |
|---|---|
| The refine flow on the Rules engine and on Workers AI Qwen. 8 of 8 live refines returned valid JSON on the first try. [Measured `docs/EVAL.md`] | **The live URL runs Rules only** (`wrangler.jsonc`: `ALLOW_WORKERS_AI "false"`, `AI_MODE "fixture"`). Its intent report is empty. The live-AI config `wrangler.app.jsonc` exists, but we have not confirmed it is deployed. |
| Quote guard, lexicon and tailor ranking: 170 Worker tests at the last full run. | **Gemini and ElevenLabs** were only tested against mocks in this session. They need real keys. |
| Browser journeys on the earlier layout (mock and real Worker). | **Piyush's canvas rebuild** (carousel, prompt bar) has *not* been re-run through the browser QA scripts. |
| Fine-tuned 4B results on 36 held-out cases. [Measured `finetune/RESULTS.md`] | No measured improvement in what the *coding agent* finally builds (see H). |

---

## B. Research and evidence

### B1. The xQc incident: what we can actually say

| Claim | Status | Source |
|---|---|---|
| From early December 2026, xQc spent streams building games (a Roblox extraction shooter and city map, then Unreal Engine 5 projects) by **talking/shouting at AI coding agents**, mostly Claude, later OpenAI Codex. | **Verified source** | DataCamp (18 Dec 2026); Sportskeeda (mod. 20 Dec); Gizmodo (14 Dec) |
| He started around **8 Dec 2026**. | Verified source (Sportskeeda) | Sportskeeda |
| Voice prompts he used: **"Do the git thing. I don't know what it is, but just do that."**, **"Swarm it!"**, **"Zerg it!"** | **Verified source** (DataCamp quotes them) | DataCamp |
| Other quotes: "Everybody back to work before I get really mad." His X post: "EVERY 'SWARM' FEELS LIKE IM SENDING PEOPLE TO WAR." | Verified source | Gizmodo |
| He ran **23 subagents on one car**, later **53 at once**, and his PC struggled ("xQc overloads his PC with 53 Claude agents"). | Verified source (reported by DataCamp and Sportskeeda) | DataCamp, Sportskeeda |
| **Cost:** Claude's usage meter showed **$8,215.37** in extra spend by the end of one broadcast. | **Reported**: DataCamp attributes it to Stream Centric, and says what he personally paid "remains unclear". | DataCamp |
| He said on stream that he topped up **$1,000**. A **$100,000** top-up was only a plan, not a bill. No receipts exist. | Reported (his own statement) | Sportskeeda |
| He described himself as **"overspending on useless prompts."** | Verified source (quoted X post) | Sportskeeda |
| **The "ragequit":** after a snowboarding prototype disappointed him, he ordered the agents to delete the whole project: **"Fire everybody and close the chat"** … **"I'm not going to have this on my computer, it's basically a virus."** | **Verified source.** Gizmodo dates it to a Sunday stream; DataCamp to the Dec 13 session. | Gizmodo, DataCamp |
| He "fired Claude" and promoted GPT-6.3 Astra to boss. | **Partly reported.** Gizmodo states he put Astra in charge and asked Claude for a handover. "Fired Fable 5.2" appears only in an embedded tweet, so call it a joke from social media. | Gizmodo |
| An OpenAI lead (Thibault Sottiaux) raised his token allowance. | Verified source | Gizmodo |
| "I'm not Sam Altman", "Optimus Prime", "gauntlet loop", "maximum tokens" | **Not found in any source we could read.** Our fixtures `xqc-1.txt` and `xqc-2.txt` are **our own written pastiches**, not transcripts. | — |

**Wording rules for the stage:**

- Say: "reportedly, one stream's usage meter showed over eight thousand dollars".
- Never say "he spent $100k" or "he lost $8,000 to bad prompts".
- Never present our sample transcripts as his words. Call them "in the style of".
- The honest framing: he didn't fail because the models are weak. He had unlimited budget and the best agents, and still ended a session telling them to delete everything. His own words, "overspending on useless prompts", are the thesis.
- **Disclosure already in repo:** the sticker uses a photo "shared with his permission" (`DISCLOSURE.md`). Do not imply endorsement.

**Clip:** if you attach the reel, I will check it against this table. Use only the moment that matches a verified row, ideally the "fire everybody / close the chat" deletion or a "swarm it" moment. Keep it to 10–15 s.

### B2. The underlying problem (external evidence)

Most of these are recent preprints. Cite them as "research suggests", not as settled fact.

- **Non-experts fall back on trial and error.** Zamfirescu-Pereira et al., *Why Johnny Can't Prompt* (CHI 2023) is the well-known study: non-experts prompt opportunistically and struggle to generalise. It is widely cited, but we have **not re-read it this session**, so check the exact wording before quoting. The enterprise study arXiv 2403.08950 also documents iterative prompt editing in practice.
- **The "instruction/envisioning gap":** people struggle to put their intent into words up front, and iteration alone may not close the gap. (*Bridging the Gulf of Envisioning*, arXiv 2309.14459)
- **Repeating similar prompts when the model drifts leads to frustration and stagnation. Showing the model's interpretation helped users revise their goals.** (OnGoal, arXiv 2508.21061) This one directly supports our intent report: show the user what the model understood.
- **Requirement-focused prompting helps:** users who were trained to think in requirements made more requirement-related edits. (arXiv 2409.08775) This supports turning rambling into explicit requirements.
- **Interfaces without scaffolding leave users stuck in trial and error.** (arXiv 2608.07494, survey of 450 participants)

### B3. Evidence from our own repo (usable on stage)

**[Measured `docs/EVAL.md`], Workers AI Qwen 3.8 27B:**
- 8 of 8 live refines returned valid JSON first try, and the quote guard had to drop 0 quotes in live runs.
- Hinglish "site crash ho gayi thi" became a constraint ("must not crash under load"), with load balancing put under *suggested*.
- A Devanagari input kept its quotes in Devanagari, and the prompt came out in English.

**[Measured `finetune/RESULTS.md`], 36 held-out cases:**

| Model | Quote recall | xQc slang missed | Mean latency |
|---|---|---|---|
| Stock Qwen3-4B | 0.000 | 50% | 9.5 s |
| Our fine-tuned 4B | 0.623 | 21.4% | **5.8 s** |
| Qwen 3.8 27B (Workers AI) | **0.922** | **14.3%** | 15.9 s |

**[Measured], cost:** Qwen 27B averages about 168 neurons per refine, so the free daily allowance covers about 59 refines.

**[Measured `apps/bench/docs/RESULTS.md`]:** the honest negative result. Planning first was **slower** (median +7.3 s per pair) with **slightly more passes** (12 vs 11 of 15 warm; 9 vs 6 of 10 cold), on a small sample from one machine. Use this only if asked, or as a credibility beat: "we measured, and here's the bad news too."

---

## C. Presentation storyline

Recommended order. It deviates from the brief in one way: the demo is woven in as two short clips plus one live moment, instead of one big demo block. That keeps the problem and the solution side by side.

| # | Section | Purpose | Hands off to |
|---|---|---|---|
| 1 | **Cold open: xQc** (clip) | Instant recognition and laughter. A man with unlimited budget and the best AI on earth telling it to delete everything. | "Why did that happen?" |
| 2 | **The real problem** | It isn't the model. It's the hand-off: intent gets lost between the head and the prompt box. Research plus his own words. | "Everyone does a quieter version of this." |
| 3 | **Why it matters** | The cost is real: retries, tokens, time. Non-experts are the people now being told "just talk to the AI". And for websites, the result is the same generic AI look. | "So we built a translator, not a better model." |
| 4 | **IntentOS in one line + reveal** | The value proposition before any mechanics. | "Here's what it does with an actual rant." |
| 5 | **Demo 1: the translation** | A rant goes in; a prompt, quote-backed report, one question, xQc counter and token meter come out. | "But most people aren't asking to swarm. They're asking for a website." |
| 6 | **Demo 2: the tailor** | A fest/tournament site request leads to three looks, a reference, and a phased plan with a Playwright self-check. The user never sees a library name. | "How does this hold up technically?" |
| 7 | **How it works** (simple, then technical) | Engines, guards, lexicon in code, fine-tune, ranking with no network. | "And how is that different from what exists?" |
| 8 | **Differentiation, honestly** | What others already do, and the one thing nobody does: showing its work with quotes. | "What we measured, and what we didn't." |
| 9 | **Evidence + honesty beat** | Real numbers, including the bad ones. That builds judge trust. | "So where does this go?" |
| 10 | **Close** | Call back to xQc: the same rant, now a spec. One line to remember. | Q&A |

---

## D. Presenter script

Target: **5 minutes**. Two speakers work best (A = story, B = demo/tech), but it works solo. Words in *[brackets]* are cues, not speech.

### 1. Cold open (0:00–0:35)

*[xQc clip, 10–15 s: the "fire everybody, close the chat" deletion, or a "swarm it" moment.]*

> That's xQc. One of the biggest streamers in the world. Earlier this month he spent his streams building video games by shouting at AI coding agents. Not typing. Shouting. "Swarm it." "Zerg it." And my personal favourite: "Do the git thing. I don't know what it is, but just do that."
>
> He had the best models money can buy. At one point, reportedly, fifty-three agents running at once on his PC. One stream's usage meter reportedly showed over eight thousand dollars. And after all that, he told the agents to delete the entire project. Quote: "It's basically a virus."
>
> He even put it better than we could. In his own words, he was "overspending on useless prompts."

### 2. The real problem (0:35–1:15)

> Here's the thing. The AI wasn't stupid. "Do the git thing" is actually a perfectly good instruction: make a checkpoint you can roll back to. The model just never got told that.
>
> That's the gap. What's in your head comes out of your mouth as rambling, slang, half English, half Hindi, mixed up with complaints like "last time the site crashed." And the model has to guess. When it guesses wrong, you rephrase. And again. Every retry costs time, tokens and patience.
>
> Researchers have a name for this: people struggle to put their intent into words up front, so they fall back on trial and error. And one study found something we really liked: when you show people *what the model understood*, they stop repeating themselves and start fixing the actual misunderstanding.

### 3. Why it matters (1:15–1:35)

> And this isn't just a streamer problem. Every student, every small business, every non-coder is now being told "just talk to the AI." Most of them are asking for the same thing: a website. And when they do, they get the same purple-gradient AI template everyone's already seen, because "make it look good" is not a spec.

### 4. The reveal (1:35–1:50)

> So we didn't build a better model. We built a translator. This is IntentOS. You say it badly, and it hands your coding agent a real spec. And it shows its work, so you can see exactly what it heard and what it guessed.

### 5. Demo 1: the translation (1:50–2:50)

*[Clip D1, or live.]*

> This is a rant in xQc's style. *[Paste the sample or speak it.]* Git thing, swarm it, "we want Optimus Prime." I hit refine.
>
> Top right: the prompt. Clean English. "Initialise a git repository and commit work in small steps. Split the work across parallel subagents. Aim for the highest quality bar." (The exact wording varies by engine; quote whatever your recording shows.) That's what he meant.
>
> But the part we're proudest of is this, the intent report. Four columns. What you *said*, what it *inferred*, what it *suggests*, and what it *doesn't know*. Every "said" and "inferred" item has your exact words next to it. And here's the rule: if the model can't point to the words you actually used, our code throws that item away. It's not allowed to put words in your mouth.
>
> It also asks one question, never a list. You can tap A, B or C, or just answer out loud.
>
> And this counter? That's code, not AI. It caught five xQc-isms and turned each one into an actual instruction. *[Let the sticker smash.]* Yes, the sticker is mandatory.

### 6. Demo 2: the tailor (2:50–3:50)

*[Clip D2.]*

> Now a normal person. "Bro, make a loud night site for our campus badminton tournament, show fixtures, let people register, no purple."
>
> IntentOS recognises it's a website, so instead of asking "React or Vue, GSAP or Framer Motion?", which this person will never know, it asks one question they *can* answer: which of these feels like you? Three looks, ranked against what they said. "No purple" is respected. "Night" pushed it toward a dark palette.
>
> Got a reference? Drop in a photo or a link to a site you like. It reads the colours and fonts and folds them in.
>
> Pick one, and the prompt rewrites instantly. No extra AI call. And look at what the agent gets now: a phased build plan. Design rules from taste-skill and Impeccable, components from React Bits, smooth scroll with Lenis, motion with GSAP. Then the important bit: Playwright. The agent has to open its own site, take screenshots, click through every interaction, and fix what's broken, up to five rounds, before it calls itself done.
>
> The user never saw a single library name. They picked a vibe. We did the tailoring.

### 7. How it works (3:50–4:20)

**Simple:**
> Under the hood it's one Cloudflare Worker. Your words go in, a model drafts the report, and then plain code checks the model's homework: quotes must match, slang gets translated by rules, not guesses.

**Technical** (for technical judges; skip if short on time):
> Four engines: a no-model rules engine; Qwen 3.8 27B on Workers AI; Gemini Flash-Lite; and our own Qwen3-4B, fine-tuned with LoRA on 260 examples, that runs on a laptop through a Cloudflare Tunnel. On 36 held-out cases the fine-tune took quote recall from zero to 0.62 and is the fastest of the three at under six seconds. The 27B is the most accurate at 0.92. Output is schema-constrained JSON with one retry and a safe fallback. Every send asks for consent first.

### 8. Differentiation (4:20–4:40)

> To be clear: voice dictation exists. "Enhance prompt" buttons exist. There's even an open-source Hinglish-to-prompt tool. What we couldn't find anywhere is a tool that *shows its work*: said versus guessed, with your own words as proof, and that refuses to invent requirements. Plus a tailor that turns "make it look good" into a real design brief.

### 9. Honesty beat (4:40–4:50)

> And we measured ourselves. Planning first made our local test runs a few seconds slower, and we haven't yet proven the final sites are better. That's the next experiment, and it's written up in the repo.

### 10. Close (4:50–5:00)

> xQc had unlimited tokens and still ended up deleting everything. The problem was never the money or the model. It was the hand-off. IntentOS fixes the hand-off. Say it badly. We'll handle the rest.

---

## E. Content and media requirements

| # | Item | Where | What it communicates | Status |
|---|---|---|---|---|
| 1 | xQc clip, 10–15 s (the deletion, or "swarm it") | §1 | Instant recognition: money and power, and still frustration | **You to supply.** I'll check it against B1. Check the clip's licensing/fair use; the sticker permission covers only the photo. |
| 2 | Screenshot of the news coverage (Gizmodo/DataCamp headline) | §1 | It's real and public, not a joke we made up | Capture |
| 3 | His quote "overspending on useless prompts" (the X post) | §1 end | Thesis in his words | Capture from Sportskeeda's embed |
| 4 | Research one-liners (gulf of envisioning, OnGoal) | §2 | It's a known, studied problem | Text only, from B2 |
| 5 | Demo clip D1: the translation | §5 | Rant to spec, quote-backed report | Record (F) |
| 6 | Demo clip D2: the tailor | §6 | Website to three looks to plan with Playwright | Record (F) |
| 7 | Optional clip D3: voice plus spoken answer | §5 or Q&A | Fully hands-free | Record only if a voice provider is live |
| 8 | Architecture diagram (simple: words → Worker → model → **code checks** → prompt, report, kit) | §7 | "Model drafts, code verifies" | Create |
| 9 | Fine-tune comparison table (B3) | §7 | Engineering depth, real numbers | From `finetune/RESULTS.md` |
| 10 | "Others vs us" table (voice dictation / enhance button / PromptDe / IntentOS) | §8 | Honest positioning | From `docs/NOVELTY.md` |
| 11 | Before/after card: raw rant vs refined prompt, side by side | §5 or §10 | The transformation in one glance | Use real output from a live-AI run, not the mock |
| 12 | Memes (see below) | Throughout | Personality | Create or choose |

**Humour beats that support the story:**

- **"Do the git thing"**, then the prompt line that translates it. The joke *is* the product.
- **The sticker smash** on the xQc counter. A real UI moment, not an inserted meme.
- **"Swarm it" next to "EVERY SWARM FEELS LIKE IM SENDING PEOPLE TO WAR"**: his own escalation.
- **The "this is fine" dog** for the retry loop (rephrase, regenerate, rephrase). Use it once, in §2.
- **Purple gradient bingo** in §3: a 2×2 grid of identical AI-template hero sections, then "no purple" respected in the demo.
- **The tailor line:** "You picked a vibe. We did the tailoring."

---

## F. Demo recording plan

**General rules:**
- Record against the **real Worker with a live model** (Cloud/Qwen or Gemini). **Never the mock**: it invents report items.
- Record at 1440×900 (or 1920×1080), browser zoom 100%, OS notifications off.
- Use a clean name, e.g. "Demo".
- The consent dialog appears on every send. Either click it on camera and say "it asks before anything leaves your machine", or cut it in editing.

### D1: "Say it badly" (about 50 s)

| Time | Action | What the audience sees | Narration (see script §5) |
|---|---|---|---|
| 0–5 s | Click the sample "xQc: do the git thing" (or speak it) | The rant fills the prompt bar | "A rant in xQc's style." |
| 5–8 s | Click Refine, accept consent | Thinking state | — |
| 8–20 s | Wait for the result; the canvas frames appear | Result frame plus the prompt | "Clean English…" |
| 20–35 s | Pan to the Intent report; hover a *said* item and its quote | Four groups with quotes | "Every item has your exact words…" |
| 35–42 s | Show the question; tap A | The question, then an updated prompt | "One question, never a list." |
| 42–50 s | Zoom on the xQc counter and token meter | Sticker smash, the count | "That's code, not AI." |

**Point it makes:** intent in, spec out, with the model's work shown.

**Watch for:**
- Qwen can take 12–40 s per refine [Measured]. Speed up the wait in editing (and say so), or record on Gemini.
- The Local fine-tuned engine is faster, but it needs the laptop tunnel running.

### D2: "Pick a look" (about 60 s)

| Time | Action | What the audience sees | Narration (see script §6) |
|---|---|---|---|
| 0–6 s | Type or speak: "bro make a loud night site for our campus badminton tournament, show fixtures and let people register, no purple" | Typed request | "Now a normal person." |
| 6–15 s | Refine | Loading animation (the LatticeLoader), then a carousel of 3 looks with fit % | "Which of these feels like you?" |
| 15–25 s | Swipe the carousel; tap "show me others" once, then go back | More looks | "Ranked against what they said." |
| 25–35 s | Add a reference link (e.g. a site you like), accept consent | Swatches/fonts appear | "Drop in a link…" |
| 35–50 s | Pick a look; scroll the Prompt frame to the phased plan | Phases naming the tools, then Playwright | "Look at what the agent gets…" |
| 50–60 s | Open Kit files: `DESIGN-DIRECTION.md`, `.mcp.json` | The kit files | "They picked a vibe. We did the tailoring." |

**Point it makes:** the user never sees jargon; the agent gets an expert brief.

**Before recording:** the canvas/carousel UI is new (Piyush's rebuild). Rehearse it once and confirm "show me others", the reference link and Figma all still work in that layout.

### D3 (optional): Hands-free (about 25 s)

| Action | Result |
|---|---|
| Ctrl+M, speak the Hinglish college-fest request | The orb follows your voice, auto-stops, then the transcript appears |
| Refine, then pick option D "Speak" on the question | The question is read aloud and you answer by voice |

**Point it makes:** you never have to type. **Only record this if ElevenLabs or Workers AI voice is live** (unverified this session).

---

## G. Presentation timing (5:00 total plus Q&A)

| Section | Time | Cumulative |
|---|---|---|
| 1. Cold open, xQc | 0:35 | 0:35 |
| 2. Real problem | 0:40 | 1:15 |
| 3. Why it matters | 0:20 | 1:35 |
| 4. Reveal | 0:15 | 1:50 |
| 5. Demo 1, translation | 1:00 | 2:50 |
| 6. Demo 2, tailor | 1:00 | 3:50 |
| 7. How it works | 0:30 | 4:20 |
| 8. Differentiation | 0:20 | 4:40 |
| 9. Honesty beat | 0:10 | 4:50 |
| 10. Close | 0:10 | 5:00 |

**If the slot is 3 minutes:**
- Cut §3 into §2.
- Cut the technical half of §7.
- Shorten each demo to 40 s.
- Drop §9 into Q&A.

---

## H. Missing information and weaknesses

### H1. Claims we cannot support (do not say them)

- **"Saves tokens / saves money"** for website requests. The tailored plan adds roughly 1,000+ tokens, so the prompt is often *bigger* than the input. The meter shows this honestly. Say "fewer wasted retries" only as a *hypothesis*.
- **"Better websites" / "higher success rate".** Not measured. The paired benchmark is mixed: slightly more passes, slower, small sample, a different pipeline (Studio, local 4B).
- **"First" anything** (voice-to-prompt, Hinglish, xQc slang). All are false per `docs/NOVELTY.md`.
- **Fit %** comes from keyword matching, not understanding. If asked, call it a heuristic.
- **"Understands your reference."** It reads colours, brightness, fonts and the title. It does not understand layout; the agent does that later with Playwright or the image.
- **Exact xQc spend.** Only "reportedly over $8,000 on one stream's meter" (Stream Centric via DataCamp), or "he said he topped up $1,000".
- **Our sample rants are not his quotes.** "I'm not Sam Altman", "Optimus Prime" and "gauntlet loop" were not found in any source.

### H2. Things to verify or fix before presenting (no code changes made here)

1. **The live URL is Rules-only.** Judges who try it get an empty intent report. Deploy `wrangler.app.jsonc` (live AI) or present from a machine with a live engine. This is your biggest risk.
2. **Rehearse on Piyush's new canvas UI.** The browser QA scripts were not re-run after the rebuild.
3. **Gemini and ElevenLabs** need real keys and one real test each.
4. **Latency on stage.** Qwen 27B averaged about 22 s, with a worst case of 41 s [Measured]. Pre-record demos, or use Gemini or the Local engine live.
5. **Consent dialogs.** One per action. Mention them as a privacy feature rather than hiding them.
6. **Rights to the xQc clip.** The sticker photo permission (DISCLOSURE.md) does not automatically cover stream footage.
7. **Hackathon rules.** DISCLOSURE.md says the work was prepared on 19 Dec, before the event, and that HackDay TIU requires a repo created after 12:00 on 20 Dec. `TEAM_WORK_SPLIT.md` mentions moving to `ujandey/IntentOS`. Confirm with the organisers what is allowed, and disclose it upfront. A judge discovering it later is worse.
8. **The README pitches three products** (Studio, Playtest, refiner). Align it with the website-refiner story before judges open the repo.
9. **AI-written code** (DISCLOSURE.md: Claude Code wrote the code). Be ready to answer "what did *you* do?" Answer with the product decisions, evaluation, fine-tune data and honesty work.

### H3. Experiments that would let us make stronger claims

| Claim we want | Experiment |
|---|---|
| "Fewer retries" | Ten people each try to get a target site from a coding agent: raw prompt vs IntentOS prompt. Count turns until satisfied and total tokens. |
| "Tailored sites look less generic" | Same 5 requests built by the same agent with and without the tailored plan. Blind rating by 5 people, plus Impeccable/axe scores. |
| "The report catches misunderstandings" | For 20 transcripts, count how often users edit or reject an *inferred* item. |
| "Fit % is meaningful" | Ask 10 users to rank the 9 looks for their own request, then compare with our ranking. |

### H4. Research still to do

- Re-read *Why Johnny Can't Prompt* (CHI 2023) for an exact quotable line.
- Read the Decrypt article (it blocked our fetch).
- Find the original source of the $8,215.37 meter figure (Stream Centric) if you want to show it.

---

## Sources

- Gizmodo, A. Dellinger, 14 Dec 2026: https://gizmodo.com/streamer-xqc-is-rage-prompting-a-video-game-with-openais-help-he-should-probably-relax-2000852426
- DataCamp, A. A. Awan, 18 Dec 2026: https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions
- Sportskeeda, R. Majumdar, modified 20 Dec 2026: https://www.sportskeeda.com/us/streamers/what-xqc-spend-claude-tokens-vibe-code-game
- Decrypt (not readable, 403): https://decrypt.co/385215/xqc-rage-coding-ai-prompt-engineering-officially-dead
- Bridging the Gulf of Envisioning: https://arxiv.org/pdf/2309.14459
- Exploring Prompt Engineering Practices in the Enterprise: https://arxiv.org/abs/2403.08950
- OnGoal: https://arxiv.org/pdf/2508.21061
- Requirement-Driven LLM Use: https://arxiv.org/pdf/2409.08775
- User Perspective Survey for LLM Prompting: https://arxiv.org/pdf/2608.07494
- Internal: `docs/EVAL.md`, `finetune/RESULTS.md`, `apps/bench/docs/RESULTS.md`, `docs/NOVELTY.md`, `KNOWN_LIMITATIONS.md`, `DISCLOSURE.md`
