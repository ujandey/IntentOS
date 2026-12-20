# Intentos novelty check

This page compares Intentos with tools that already exist. It is meant for judges, and to stop us overclaiming.

Labels:

- **Verified (URL)**: we fetched that page on 2026-12-19 and the claim comes from it.
- **Judgment**: our opinion, not a sourced fact.

## Short answer

Most parts of Intentos already exist somewhere. Voice dictation into coding agents is a crowded market. "Improve my prompt" buttons are common. At least one open-source project already turns Hindi, English and Hinglish speech into English prompts for coding agents. Several fan projects already map xQc slang to agent workflows. The part we could not find elsewhere is the intent report: every stated or inferred item carries a verbatim quote, and the code drops any item whose quote is not in the transcript. A limited search like ours cannot prove that nobody has built this.

## Landscape

### Voice dictation for developers

| Tool | What it does | Overlap with Intentos |
|---|---|---|
| Wispr Flow | Dictation that removes filler words, catches self-corrections and formats text "in every app", including terminals, code editors and Cursor. Its model claims "leading accuracy in 14 languages", and Hindi is one of them. Verified (https://wisprflow.ai/) | Voice in, cleaned text out, Hindi supported. The page does not describe a prompt-rewriting feature. Verified (same URL) |
| Superwhisper | AI dictation with custom modes ("specialized prompts for different tasks"). It is pitched at Cursor, Claude Code, Codex and other agentic coding apps, and Pro can translate 100+ languages to English. Verified (https://superwhisper.com/) | A custom mode could be told to write a coding prompt in English from any language. Judgment: this covers much of our "rambling speech to English prompt" step. |
| Aqua Voice | Dictation that "types the sentence you meant". Its demos dictate prompts into Claude Code and Codex, and Edit Mode lets you say what to change. Verified (https://aquavoice.com/) | Voice to coding agents. The page does not mention a structured report or multilingual dictation. Verified (same URL) |
| VoiceInk | Open-source (GPL-3.0) macOS dictation that runs offline, with context awareness and "AI-powered modes". Verified (https://github.com/Beingpax/VoiceInk) | Voice plus AI rewriting modes. Nothing specific to coding prompts is listed. |
| Earheart | Local dictation built for coding agents: it pastes into Claude Code, Codex or Cursor. Its default mode only removes "ums", and "Dictation never treats your words as instructions." Verified (https://github.com/earheart-hq/earheart) | Same audience. It deliberately does not rewrite intent, which is the opposite choice to ours. |
| Windsurf / Devin Cascade | Has voice input that "can transcribe your speech to text". No prompt enhancement is described. Verified (https://docs.devin.ai/desktop/cascade/cascade) | Built-in voice input inside an agent. |

### "Enhance prompt" features in AI tools

| Tool | What it does | Overlap |
|---|---|---|
| Augment Prompt Enhancer | Rewrites a rough prompt using "context from your codebase and session". It shows "how the model interpreted your request" so you can edit before sending. Verified (https://www.augmentcode.com/blog/prompt-enhancer-live-in-augment-chat) | Close to our core loop: rough request in, better prompt out, interpretation shown. It also uses repo context, which Intentos does not. |
| OpenAI Playground "Generate" | Uses meta-prompts to generate or improve prompts. Its meta-prompt tells the model to keep user-provided details. Verified (https://developers.openai.com/api/docs/guides/prompt-generation) | A general prompt rewriter. It is not voice-first and not made for coding agents. |
| Lovable | No enhance button is described. Its Plan mode asks "focused, often insightful follow-up questions" before building. Verified (https://docs.lovable.dev/prompting/prompting-one) | Asking clarifying questions before building. |
| Cursor (docs now served as "Grok Build") | Agent docs describe an "Ask questions" tool to "Ask clarifying questions during a task". No prompt enhancement is described. Verified (https://docs.grok.com/build/agents-window/agent/overview, the redirect target of cursor.com/docs/agent/overview) | Clarifying questions already exist inside agents. |
| Claude Code | Has a plan mode where "Claude reads files and proposes a plan before starting the work." Verified (https://code.claude.com/docs/en/common-workflows) | Agents already plan before acting. |
| Bolt.new | The home page shows "Plan" and "Build now" next to the prompt box. Nothing is labelled "enhance prompt". Verified (https://bolt.new/) | Plan step only. We did not confirm an enhance feature. |
| v0 | The docs index shows a prompting guide and no enhance feature. Verified (https://v0.app/docs) | Little. |
| Anthropic Console prompt improver / generator | Not verified. Both doc URLs redirected to a general prompting best-practices page, so we make no claims about them. | Unknown. |

### Prompt optimisers

| Tool | What it does | Overlap |
|---|---|---|
| linshenkx/prompt-optimizer | About 43.8k stars. One-click, multi-round prompt optimisation, with an arena to compare models and scoring to check "whether a prompt has truly improved". Verified (https://github.com/linshenkx/prompt-optimizer, star count from https://api.github.com/search/repositories?q=prompt+optimizer&sort=stars&per_page=10) | Prompt rewriting. It is not voice-first and has no intent report. |
| DSPy | "Programming, rather than prompting" language models, with algorithms that optimise prompts and weights against a metric. Verified (https://github.com/stanfordnlp/dspy) | Different goal: it tunes prompts for pipelines, not one-off human requests. |
| PromptPerfect | Only the page title was readable: "AI Prompt Generator and Optimizer". Verified (https://promptperfect.jina.ai/) | Prompt rewriting, details unknown. |
| Others in GitHub search | gepa-ai/gepa, microsoft/PromptWizard, meta-llama/prompt-ops and others. Verified as search results only (https://api.github.com/search/repositories?q=prompt+optimizer&sort=stars&per_page=10) | Automatic prompt optimisation is a mature field. |

### Hindi / Hinglish to English prompts

| Tool | What it does | Overlap |
|---|---|---|
| ITISH7/PromptDe | "Voice-to-agent prompt compiler for Hindi, English, and Hinglish." You speak or type, it transcribes with Whisper, and it produces "a structured English prompt ready for a coding agent" in Quick, Standard or Detailed modes. Verified (https://github.com/ITISH7/PromptDe) | **Very close to our core pitch.** The README does not mention stated vs inferred separation, clarifying questions, token counts or slang. Verified (same URL) |
| Eternal9294f/PromptBolo | Turns "rough, casual thoughts and Hinglish ideas into clean, structured prompts". It shows the original and refined text side by side. Voice is "Experimental". Verified (https://github.com/Eternal9294f/PromptBolo) | Hinglish to structured prompt, aimed at general AI use rather than coding agents. |
| HinglishEval | A benchmark of code-generation models on Hinglish prompts (HumanEval translated to Hinglish). Verified (https://github.com/mrigankpawagi/HinglishEval) | Shows that Hinglish coding prompts are a recognised problem. |

### Agent skill packs and the kit

| Project | What it is | Overlap |
|---|---|---|
| pstack (PickleBoxer port) | A Claude Code port of "rigorous engineering skills for coding agents", including swarm, verification, interrogate and unslop skills. Verified (https://github.com/PickleBoxer/pstack) | Our `skills.md` names skills like these. pstack is a skill pack, we only suggest skills. |
| anthropics/skills | Anthropic's public repo of Agent Skills: folders with a `SKILL.md` that has `name` and `description` frontmatter. Verified (https://github.com/anthropics/skills) | The standard format our kit should point to. |
| AGENTS.md | "A simple, open format for guiding coding agents", supported by Codex, Cursor, Jules, Copilot's coding agent and many others. Verified (https://agents.md/) | Our generated `AGENTS.md` uses an existing open format. Generating one is not new. |

### xQc slang to agent instructions

| Project | What it does | Overlap |
|---|---|---|
| lucifertrj/xqcstack | Agent skills triggered by xQc phrases: "swarm it" runs parallel subagents, "swarm everything", "let me cook", and a "translate my slop" skill that decodes messy prompts. Verified (https://github.com/lucifertrj/xqcstack) | **Same idea as our lexicon**, as installable skills. |
| rhsiun/xqc-mode | Mainly rewrites normal prompts into xQc style, and also has a reverse mode that turns xQc-speak into "a clean task list". It maps "swarm it", "zerg it" and "Do the git thing first so we can go back". Verified (https://github.com/rhsiun/xqc-mode) | Overlaps on `swarm`, `zerg` and `git_thing`, in both directions. |
| mathlance/xqc-slop-prompts | Skills for SWARM IT, ZERG IT, DO THE GIT THING (make a restorable git checkpoint) and others. Verified (https://github.com/mathlance/xqc-slop-prompts) | Overlaps on `swarm`, `zerg` and `git_thing`. |
| Other xQc repos | GitHub search returned 33 repos for "xqc prompt", for example xQcify-for-Codex and xqc-agent-prompt. Verified as search results only (https://api.github.com/search/repositories?q=xqc+prompt&per_page=10) | The meme is already well mined. |

### Stated vs inferred requirements with quotes

A GitHub repo search for "stated inferred requirements prompt" returned 0 results. Verified (https://api.github.com/search/repositories?q=stated+inferred+requirements+prompt&per_page=10). We fetched no general web search results (see Method and limits). The closest thing we found is Augment showing how the model interpreted your request, which is not quote-grounded. Verified (Augment URL above).

## What is actually different about Intentos

| Candidate | Rating | Why |
|---|---|---|
| Intent report split into said / inferred / suggested / unknowns, each said or inferred item with a verbatim quote, and code that drops items whose quote is not a substring | **Moderate to strong** | No tool we checked does this. Augment shows its interpretation, PromptDe and PromptBolo only output a prompt, and PromptBolo shows a side-by-side diff. Judgment: the grounding check is simple, but the rule that a symptom never becomes a required fix, plus explicit unknowns, is a real stance on not putting words in the user's mouth. Quote-grounded extraction is a known technique in other LLM areas, so the idea is not new in general. Applying it to coding-agent prompts looks uncommon. |
| Hindi / Hinglish in, English prompt out | **Not novel** | PromptDe does exactly this for coding agents (verified). PromptBolo does it for general prompts, and Superwhisper translates to English (verified). |
| xQc slang lexicon mapped to agent instructions | **Weak** | xqcstack, xqc-mode and xqc-slop-prompts already map "swarm", "zerg" and "do the git thing" to concrete agent behaviour (verified). Our differences are small: detection runs in code rather than as skill triggers, and phrases like "I'm not Sam Altman", "Optimus Prime" and "gauntlet loop" may not appear in those repos (we did not check every repo). Judgment: present it as a fun feature, not an invention. |
| Token meter with raw vs refined tokens and the engine's own spend | **Weak to moderate** | We found no prompt tool that reports its own token cost next to the savings. Judgment: token counting is trivial, and agents and API consoles already show usage. Showing the engine's own cost is an honesty feature. It is a good design choice but not an invention. |
| At most one clarifying question, A/B/C options or a spoken answer read aloud | **Weak** | Clarifying questions exist in Lovable Plan mode and Cursor/Grok Build's "Ask questions" tool (verified). Judgment: capping it at one question and allowing a voice answer is a UX choice, not a new capability. |
| Generated kit (AGENTS.md, skills.md, mcp.example.json) | **Not novel** | AGENTS.md and SKILL.md are established formats (verified). Generating starter files is common. Judgment: useful glue, not a differentiator. |
| The combination: voice in any of three languages, a grounded report, one question, a meter and a kit | **Moderate** | Judgment: we found no single tool with all of these together. Combinations are easy to copy, so this is a product-design claim, not a technical one. |

### What we can honestly say

- "Intentos shows its work: every inferred requirement is tied to a quote from what you said, and anything it cannot ground is dropped."
- "It keeps symptoms, suggestions and unknowns apart instead of guessing."
- Do not say "first voice-to-prompt tool", "first Hinglish prompt tool" or "first xQc slang tool". All three are false based on the pages above.

## Method and limits

- Research date: 2026-12-19.
- Method: we fetched product pages, docs and GitHub READMEs directly. We used the GitHub repository search API for "hinglish prompt", "prompt optimizer", "voice prompt claude code", "prompt enhancer coding agent", "xqc prompt" and "stated inferred requirements prompt".
- General web search was not available. DuckDuckGo returned a bot challenge, so we have no web search results. Products that are only described in blogs, app stores or social media are likely missing.
- Not verified (fetch failed or redirected elsewhere): the Anthropic Console prompt improver and prompt generator docs, and the Bolt support article on prompting (404). We make no claims about them.
- PromptPerfect returned only its title.
- The GitHub search results for "voice to prompt coding agent" and "prompt enhancer coding agent" were mostly irrelevant or cut off.
- Star counts and README contents change over time.
- Not finding something in a limited search does not prove it is new. Treat every "we found no tool that does X" above as a statement about our search, not about the world.

