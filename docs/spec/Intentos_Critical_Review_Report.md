# Intentos — Critical Product and Technical Review

**Review date:** 19 December 2026  
**Reviewed artifact:** `INTENTOS(1).md` — *Intentos: voice prompt refiner (MLH hackathon at TIU, Kolkata, 20 Dec 2026)*  
**Purpose:** Identify the plan's strongest ideas, technical and product risks, missing decisions, and a more credible MVP that can be demonstrated and evaluated.

---

## 1. Executive assessment

Intentos has a credible core idea, but the current plan is trying to build too much around an insufficiently defined core.

The strongest product concept is **not voice transcription or prompt polishing**. It is turning an imperfect explanation into an explicit, inspectable specification, while showing the user what was understood and keeping guesses separate from confirmed requirements.

The current proposal risks becoming a voice-to-prompt rewriter with a technical thesaurus. Its most consequential weakness is that it can convert a vague symptom into a specific engineering solution without enough evidence. For example, mapping "make it not crash when lots of people sign up" directly to rate limiting and request queueing may be technically plausible, but it is not established by the user's statement. The underlying issue could be database capacity, a connection-pool limit, an application bug, a race condition, or infrastructure capacity.

**Overall verdict:** keep the intent-compilation and confirmation workflow; simplify the model and integration plan; remove fine-tuning from the hackathon critical path; and make evidence, uncertainty, evaluation, privacy, and downstream task success first-class parts of the design.

### Highest-priority changes

1. Preserve the distinction between what the user said, what the system inferred, and what the system recommends.
2. Do not fine-tune a model for the hackathon. Benchmark a pretrained Qwen model first.
3. Preserve the raw transcript; never let cleanup erase corrections, negation, or uncertainty.
4. Build one reliable end-to-end flow before attempting three AI-site integrations or stretch features.
5. Evaluate whether Intentos improves downstream task success, not merely whether it produces a shorter or more polished prompt.
6. Treat the concept map as retrieval-supported suggestions, not a definitive phrase-to-solution dictionary.
7. Make privacy and accessibility true product properties, not only demo claims.

---

## 2. Product definition: distinguish dictation from intent compilation

The source plan identifies a real cost: users often need multiple turns to get an AI system to understand what they want. It also correctly points out that prompt length alone is not the right success measure; the total number of turns and the work required to reach an acceptable result matter more.

However, the plan currently mixes four problems:

- **Speech capture:** converting a spoken request into text.
- **Text cleanup:** removing disfluencies and repeated words without changing meaning.
- **Intent clarification:** identifying the user's goal, requirements, constraints, preferences, and unknowns.
- **Technical diagnosis:** proposing technical causes or implementation approaches for a stated problem.

These are related but distinct. Speech recognition can be wrong even when the intent engine is good. Cleanup can damage meaning. Intent extraction can be faithful but incomplete. Technical diagnosis can be plausible but unsupported.

### Recommended positioning

> **Intentos turns your explanation into a specification you can inspect and approve before giving it to an AI assistant.**

A useful distinction:

- A dictation product asks: "Did I capture what you said?"
- A generic prompt rewriter asks: "Can I phrase this more clearly?"
- Intentos should ask: "What are you trying to achieve, what do we know, what remains uncertain, and what should the receiving AI be asked to do?"

This distinction is especially important because voice-dictation products already offer filler removal, formatting, vocabulary support, and workflows for AI tools. Wispr Flow, for example, publicly describes developer-oriented dictation, a personal dictionary, and use across ChatGPT and Claude. Intentos therefore needs to demonstrate a deeper specification and confirmation workflow, not merely cleaner speech.

### Target audience

The source plan describes non-technical users broadly, but its MVP is limited to coding and web-app prompts and uses concepts such as OAuth, rate limiting, queues, and backend technology.

A more coherent first audience is:

**Beginner builders and students who use AI coding assistants to create websites or applications, but struggle to express implementation requirements clearly.**

Start with a narrow domain such as web-app creation, authentication, registration workflows, APIs, databases, UI behaviour, and deployment. Expand later if the workflow proves generalisable.

---

## 3. Critical issue: do not convert a symptom into an asserted solution

The example in the source plan converts:

> "It crashed when everyone signed up at once; make it not crash."

into a requirement for traffic-spike handling, then suggests rate limiting and request queueing.

That may be one reasonable line of investigation, but the source statement does not establish that either technique is the correct remedy. Rate limiting can protect a service by restricting incoming requests; it does not by itself increase the system's ability to process legitimate registrations. A queue can help with certain workload patterns, but it may introduce delays and is not a universal fix.

### Required distinction in the data model

| Information class | Example | How Intentos should treat it |
|---|---|---|
| User-stated intent | The registration flow should remain available during a signup rush. | Preserve as the user's goal. |
| User-stated context | The previous version crashed during a signup spike. | Preserve with its source text. |
| Confirmed requirement | Users must be able to register during peak traffic. | Mark confirmed only after user confirmation or an unambiguous statement. |
| System inference | The service may have a capacity or database bottleneck. | Mark as inference, not fact. |
| Suggested approach | Investigate database capacity, connection pools, rate limiting, and asynchronous processing. | Present as a suggestion requiring validation. |
| Unknown | Expected concurrent users and backend architecture. | Keep unresolved; do not invent. |

The model must be allowed to say **"I cannot determine the cause from this description"** or **"none of the retrieved concepts is sufficiently supported."**

This is a central trust requirement, not a minor schema improvement.

---

## 4. The concept map: useful retrieval aid, weak moat

The source plan proposes approximately 150–300 mappings from vague phrases to technical concepts. The model retrieves a shortlist and selects concept IDs. This is a reasonable way to constrain a small model, but the number of entries is arbitrary and the concept map is not, by itself, a defensible competitive advantage.

### Risks

- Retrieval may omit the right concept from the candidate shortlist.
- A model may choose the least-wrong candidate even when none is appropriate.
- Phrase-to-concept mappings can overstate certainty.
- A technical term can sound authoritative while being unsupported by the user's evidence.
- A static concept map can become outdated or fail to represent competing explanations.

### Recommended concept record

Each concept should include:

- `concept_id`
- name and plain-language explanation
- phrases or symptoms that may indicate relevance
- preconditions and evidence needed
- plausible alternatives
- risks and trade-offs
- confidence or applicability guidance
- links to trusted technical references, where appropriate

The model should return one of:

- a supported candidate;
- multiple plausible candidates;
- no suitable candidate;
- insufficient evidence — ask a question.

The map should be called a **retrieval-supported concept catalogue**, not a knowledge moat. The more defensible asset is the accumulated, consented and carefully labelled evidence about which questions and specification structures help users preserve their intent.

---

## 5. Model and fine-tuning assessment

### Main finding: fine-tuning is not justified yet

The source plan proposes generating roughly 150 clean prompts, corrupting them programmatically, adding about 30 recorded examples, then LoRA fine-tuning Qwen2.5-1.5B for approximately 1,000 steps.

This plan has several weaknesses:

1. **Synthetic labels are not automatically correct.** Adding filler words may preserve meaning; dropping a backend field does not. If the backend is removed from the input, the correct output is an unknown backend, not the original value reconstructed from the clean source.
2. **Corruptions can change semantics.** Shuffling, deleting or replacing text can alter negation, chronology, priorities, and relationships between requirements.
3. **Dataset size is small.** Many corrupted variants from a few source prompts do not create many independent examples.
4. **Data leakage is easy.** If variants of the same clean prompt appear in both training and test sets, the test score will be inflated. Split by original prompt family before generating variants.
5. **Training may optimise for the generator.** The model may learn the synthetic corruption patterns rather than real spoken requests.
6. **A training run does not prove value.** The fine-tuned model must beat the base model on a separate, human-reviewed evaluation set.

### Recommendation for the hackathon

**Do not fine-tune.** Use a pretrained Qwen instruction model, structured output validation, a compact concept catalogue, and deterministic checks. Establish a base-model benchmark first. Fine-tuning should be a later experiment only if the benchmark shows a repeatable failure that training data can plausibly fix.

### Qwen model choice

The current plan names Qwen2.5-1.5B, while the recent architecture discussion selected Qwen3 and Ollama. These are inconsistent model and runtime decisions.

A reasonable shortlist for testing is:

- Qwen3 1.7B: a small, fast candidate for extraction and classification.
- Qwen3 4B: a possible quality/latency middle ground.
- Qwen3 8B: a stronger comparison candidate, but likely to consume more memory and may compete with speech recognition, browser, and development processes on a 16 GB machine.

The Ollama model library lists Qwen3 variants and approximate quantized download sizes; for example, its Qwen3 8B Q4_K_M entry is listed at about 5.2 GB. The model file size is not the same as total runtime memory: context/KV cache and other processes add overhead. The M5's real-world speed and memory behaviour should be measured, not inferred from parameter count alone.

**Practical recommendation:** start with Qwen3 4B for the interactive local flow and include Qwen3 8B as a quality comparison if memory and latency permit. If the priority is minimum latency, include 1.7B. Make the final choice from a small task-specific benchmark, not model marketing or general benchmark rankings.

### Runtime decision: MLX or Ollama, not both in the critical path

The source plan uses Apple MLX for inference/fine-tuning. The earlier setup discussion chose Ollama. These are different runtime paths.

- **Ollama** is simpler for a local HTTP service and rapid application integration.
- **MLX / mlx-lm** is Apple-Silicon-native tooling for local inference and LoRA/QLoRA experiments.

For the hackathon MVP, choose one. If the objective is a reliable local app integration, use Ollama. If the team already has MLX tested and needs Apple Silicon-native experimentation, use MLX. Do not spend the event converting adapters or maintaining two serving stacks.

For future fine-tuning, the current `mlx-lm` project documents LoRA/QLoRA training support, but exact support and configuration should be verified against the selected model and installed version. The mere presence of a LoRA command does not validate the proposed 30–60-minute training estimate or prove that a tiny dataset will improve this task.

### Colab T4 role

Treat Colab as an experimental environment, not the product's runtime. Colab sessions can be interrupted and resource availability varies. Also, the notebook's reported system RAM and the GPU's VRAM are separate resources; check the actual allocated GPU with `nvidia-smi` rather than assuming that "12 GB RAM" describes the GPU. Use it for controlled comparisons or training experiments, not for the live local demo.

---

## 6. Speech pipeline: keep the original and benchmark the recogniser

The source architecture uses faster-whisper. That is a plausible starting point, but there is no evidence in the plan that it has been benchmarked on the M5 or on the target users' accents and terminology.

### Failure cases that matter

- Indian English accents and varying speaking speeds.
- Hindi-English code-switching, if included in the target audience.
- Technical names: OAuth, React, Firebase, PostgreSQL, Vercel, API, etc.
- Mid-sentence corrections: "Use Firebase — no, use Supabase."
- Negation: "Do not change the backend."
- Uncertainty: "I think it is React."
- Repetition that is actually emphasis or a correction.
- Background noise, pauses, clipping, and poor microphones.

### Recommended pipeline

1. Save the original transcript for the active session.
2. Generate a separate cleaned transcript.
3. Retain source spans or timestamps where possible.
4. Compare the cleaned transcript against the original before extraction.
5. Never delete uncertain phrases, negation, or corrections merely because they resemble filler.
6. Allow the user to edit the transcript before intent extraction.

On Apple Silicon, WhisperKit is worth benchmarking because it is designed for on-device speech recognition using Apple's Core ML ecosystem. That does not automatically mean it will outperform faster-whisper on the user's M5 or target recordings; run a representative comparison.

### Minimum ASR evaluation set

Record a small test set with different speakers, accents, speeds, noise conditions, code-switching where relevant, and technical vocabulary. Record word error rate if practical, but also manually score preservation of names, negation, corrections, numbers, and uncertainty markers. Those semantic details may matter more than average transcription quality for this product.

---

## 7. Structured output needs provenance and confirmation status

The source plan's JSON fields (`goal`, `context`, `requirements`, `concept`, `from`, `missing`, `clarify`, `output_format`) are a good prototype. They are not sufficient to distinguish evidence from interpretation.

### Suggested canonical structure

```json
{
  "goal": "Build signup and login for a college fest website",
  "facts": [
    {
      "field": "frontend_framework",
      "value": "React",
      "evidence": "it's in React I think",
      "status": "stated_uncertain",
      "user_confirmed": false
    }
  ],
  "requirements": [
    {
      "id": "req_001",
      "text": "Users should be able to register for the fest",
      "evidence": "people sign up",
      "status": "user_stated"
    },
    {
      "id": "req_002",
      "text": "Registration should remain usable during peak traffic",
      "evidence": "it crashed when everyone signed up at once",
      "status": "user_stated"
    }
  ],
  "suggested_approaches": [
    {
      "text": "Investigate database capacity and request handling",
      "status": "system_suggested",
      "is_requirement": false
    }
  ],
  "constraints": [],
  "preferences": [],
  "unknowns": [
    "Backend technology",
    "Expected concurrent registrations"
  ],
  "conflicts": [],
  "questions": [],
  "user_confirmed_fields": [],
  "output_format": "code_with_brief_explanation"
}
```

### Required provenance states

At minimum, support:

- `user_stated`
- `user_confirmed`
- `stated_uncertain`
- `system_inferred`
- `system_suggested`
- `unknown`
- `rejected`

Attach evidence/source text to every material extracted field. Keep confirmation status separate from model confidence. A high-confidence model prediction is not the same as a confirmed user requirement.

### Question policy

The "at most one clarifying question" rule is a useful UI constraint but should not be a hard system limit. A prompt may need zero questions, one question, or several consequential clarifications.

Use this policy:

1. Ask only when the missing information could materially change the specification.
2. Choose the question that resolves the most consequential uncertainty.
3. Phrase questions in language the target user understands.
4. Let the user answer "I don't know" or "proceed with what we have."
5. Preserve unresolved items explicitly in the exported specification.

For example, instead of asking a beginner "Which backend are you using?", ask "Do you already have a system that stores registrations, or are you building that from scratch?"

---

## 8. Architecture and scope: the current MVP is too large

The source plan includes a Chrome extension, push-to-talk, microphone handling, local ASR, cleanup, semantic retrieval, fine-tuned model inference, an interactive review card, voice confirmation, insertion into three AI products, read-back, metrics, sponsor integrations, and stretch features.

That is too much for a short hackathon. The project has multiple failure-prone boundaries:

- browser microphone and extension lifecycle;
- local server communication;
- speech recognition;
- model inference and structured output;
- UI state and confirmation;
- injection into third-party web applications.

Chrome's Offscreen API does support a `USER_MEDIA` reason for offscreen documents that need media streams, but offscreen documents have restricted extension API access and require explicit lifecycle and messaging handling. This supports the plan's general use of an offscreen document, but also shows why extension work should be treated as a separate engineering task rather than a trivial wrapper.

### Recommended build order

**Vertical slice first:**

1. A simple extension popup or small local web UI with push-to-talk.
2. Display and allow editing of the transcript.
3. Run local Qwen extraction into the canonical JSON schema.
4. Show facts, requirements, unknowns, and suggestions separately.
5. Ask one high-value clarifying question when required.
6. Let the user approve or correct the interpretation.
7. Generate a provider-neutral prompt/specification.
8. Copy to clipboard.

After this works end-to-end, add insertion into one supported AI website. Keep clipboard export as the universal fallback.

### Defer

- Three-platform insertion.
- Fine-tuning.
- MiniLM sentence merging unless it proves value in an ablation test.
- Gemini Boost and other cloud fallbacks.
- ElevenLabs read-back.
- MongoDB Atlas and a hosted dashboard.
- Error interceptor.
- Voice Git.

Voice Git is a separate command interpretation and execution-safety problem, not a small extension of prompt compilation.

---

## 9. Evaluation: measure downstream success, not just token count

The source plan correctly states that token savings should be measured across the interaction, not by comparing prompt lengths alone. However, the proposed token meter cannot prove that the final task was completed correctly.

### Run four controlled conditions

| Condition | Input to the same downstream AI model |
|---|---|
| A | Raw speech transcript |
| B | Transcript with mechanical cleanup only |
| C | Generic AI-rewritten prompt |
| D | Full Intentos output |

For each test case, keep the receiving AI model, settings, tools, and task constant. Define acceptance criteria before running the task. Otherwise, differences may be caused by the downstream model rather than Intentos.

### Metrics

| Metric | What it tells you |
|---|---|
| Requirement preservation | Were the user's stated requirements retained? |
| Unsupported addition rate | Did Intentos invent requirements or decisions? |
| Missing-information detection | Did it identify material unknowns? |
| Conflict detection | Did it preserve and expose contradictions? |
| User correction rate | How often did users reject or repair the result? |
| Question efficiency | Did each question resolve a material uncertainty? |
| Downstream task success | Did the receiving AI produce an output meeting pre-defined criteria? |
| End-to-end turns | How many user/AI exchanges were needed? |
| End-to-end tokens | How many tokens were used across the whole task? |
| Latency | How long did capture, transcription, refinement, and review take? |

### Token counting warning

`tiktoken` is not a universal tokenizer. Token counts should use the destination model's tokenizer where available. Otherwise, label them as estimates. Count the full interaction, including follow-up messages, not only the first prompt.

### Test-set design

Build manually reviewed examples covering:

- long rambling speech;
- mid-sentence corrections;
- uncertain technology choices;
- missing backend or database;
- contradictory requirements;
- vague technical symptoms;
- explicit negative constraints;
- numbers, dates, and capacity constraints;
- technical names and acronyms;
- multilingual or code-switched speech if in scope.

Split train/dev/test by original intent family before creating synthetic variants. A test set of 15–20 examples may illustrate a demo, but it is not enough to support a broad accuracy claim.

### Ablation tests

Run these comparisons to show which component actually helps:

- Qwen alone vs Qwen + concept retrieval.
- Raw transcript vs cleaned transcript.
- Base Qwen vs any fine-tuned model, if fine-tuning is later attempted.
- One-question policy vs no-question baseline.

---

## 10. Privacy and local processing claims

The source plan's offline/private positioning is attractive, but only accurate if every stage stays local.

A cloud transcription API, Gemini Boost, ElevenLabs, remote metrics, or a hosted logging dashboard changes the privacy claim. Even if the default path is local, the product must explicitly state what leaves the device when a cloud option is enabled.

### Recommended modes

**Local mode**

- Audio and transcripts stay on the device.
- Speech recognition and intent refinement run locally.
- No remote AI API calls are made.
- Audio is discarded after processing unless the user chooses to save it.

**Cloud-assisted mode**

- The user explicitly opts in.
- The interface identifies which data is sent and to which provider.
- The product avoids sending raw audio when text is sufficient.
- The UI explains any retention or processing implications based on the provider's current terms.

### Safer wording

Avoid "zero cost" or "zero cloud tokens" as unqualified claims. Prefer:

> Intent refinement can run locally without per-request cloud AI API charges.

Local processing still uses hardware, battery, electricity, memory, and time.

### Local server security

If a browser extension calls a local FastAPI service:

- bind to loopback only;
- authenticate or otherwise validate extension-originated requests;
- validate `Origin` and use strict CORS policy as defence in depth;
- avoid exposing permissive localhost endpoints to arbitrary websites;
- do not log raw audio or full transcripts by default;
- use short-lived session state and provide a clear delete/reset action;
- validate input sizes and file types.

---

## 11. Accessibility should be a design requirement

The source plan includes voice read-back and an eyes-closed demonstration. That is not an adequate accessibility evaluation by itself.

A card-based interface with underlined substitutions and visual tooltips may be difficult for screen-reader users. Voice-only confirmation may be unsuitable in noisy environments or for users who cannot comfortably speak or listen.

Minimum requirements:

- semantic controls and meaningful accessible names;
- full keyboard navigation;
- logical focus management when the review card appears;
- screen-reader announcements for new questions and results;
- editable transcript and text-based alternatives to voice commands;
- visible and announced recording state, stop, cancel, and error states;
- no information conveyed by underline or colour alone.

If accessibility is a judging differentiator, test with an actual screen-reader user or an experienced accessibility tester. A teammate closing their eyes is not a substitute.

---

## 12. Hackathon scope and judging strategy

The MLH public Hack Days listing shows HackDay TIU in Kolkata on 20 December 2026. The public listing confirms the event listing and date/location; it does not, by itself, establish the event-specific project rules, whether pre-event code or datasets are allowed, or the exact prize categories. Confirm those details with the organisers directly.

The plan should not assume that all MLH events share identical rules. Before the event, verify:

- what code, scaffolding, datasets, and model preparation may be done in advance;
- whether fine-tuning during the event is required or permitted;
- exact submission and judging criteria;
- exact sponsor prize categories and eligibility;
- whether internet access and local model downloads are reliable at the venue.

### Demo narrative

A strong three-minute demonstration should show:

1. A real, recorded rambling request.
2. The original transcript next to the cleaned transcript.
3. The extracted goal and requirements with evidence snippets.
4. A suggestion clearly labelled as a suggestion, not a user requirement.
5. One meaningful clarifying question or an explicit unresolved unknown.
6. User confirmation and final specification export.
7. A controlled comparison against a raw transcript and generic rewrite, with actual measured results.

Do not show invented token savings, success rates, or model accuracy. State the test-set size and limitations.

---

## 13. Revised MVP specification

### Product objective

Convert a spoken or typed explanation into a user-approved, evidence-backed specification for an AI coding assistant.

### MVP must-haves

- Push-to-talk or typed input.
- Editable original transcript.
- Separate cleaned transcript; original preserved.
- Qwen-based structured extraction.
- Provenance for every material fact and requirement.
- Clear separation of user intent, inference, and suggested technical approaches.
- Unknown and conflict detection.
- Adaptive clarifying question; user can skip or say "I don't know."
- Confirmation/edit/reject controls.
- Provider-neutral final specification.
- Copy-to-clipboard export.
- Basic local-only privacy mode.
- A small, human-reviewed evaluation set.

### Explicit non-goals for the hackathon

- Training a model from scratch.
- Fine-tuning as a required deliverable.
- Autonomous code execution or Git commands.
- Solving the user's underlying engineering problem.
- Supporting every AI website.
- Cloud storage or analytics dashboards.
- A claim that the product universally reduces tokens or turns.

### Suggested architecture

```text
Chrome extension / local review UI
  ├── Push-to-talk and transcript editor
  ├── Review card (facts, requirements, suggestions, unknowns)
  └── Copy/export
          │
          ▼
Local FastAPI service (loopback only)
  ├── ASR adapter (benchmark WhisperKit / faster-whisper)
  ├── Transcript preservation and cleanup
  ├── Qwen adapter (choose one runtime: Ollama OR MLX)
  ├── Intent extractor → Pydantic schema
  ├── Concept retrieval catalogue
  ├── Deterministic provenance / schema checks
  ├── Clarifying-question policy
  └── Specification renderer
```

Do not add a database unless persistent sessions are needed for the demo. A local in-memory or file-backed session can be sufficient for a short-lived MVP, provided sensitive data is handled deliberately.

---

## 14. Go/no-go checklist

The team should consider the MVP ready only when these checks pass:

- [ ] The original transcript is preserved unchanged.
- [ ] Cleanup does not remove negation or mid-sentence corrections in the test cases.
- [ ] Every extracted requirement has source evidence.
- [ ] System suggestions are not labelled as user requirements.
- [ ] Unknown information remains unknown rather than being guessed.
- [ ] The model can return "insufficient evidence" or "no suitable concept."
- [ ] Invalid JSON or unknown concept IDs fail safely and do not silently create a misleading prompt.
- [ ] The user can reject or edit every material interpretation.
- [ ] The user can proceed without answering a question.
- [ ] Copy-to-clipboard works even if site insertion fails.
- [ ] The local service is not exposed beyond loopback and has basic request validation.
- [ ] The demo works without a cloud API.
- [ ] Results are compared against raw transcript and generic rewrite baselines.
- [ ] All displayed performance numbers come from actual tests.

---

## 15. Final recommendation

The project should optimise for **trustworthy intent compilation**, not for the number of ML components it contains.

A small Qwen model, a careful schema, evidence-backed extraction, a compact concept catalogue, and a well-designed confirmation interface are enough to demonstrate the core idea. A fine-tuned model, three platform integrations, voice Git, and sponsor dashboards are not.

The winning demonstration is not "we trained our own 1.5B model." It is:

> "Here is what the user said. Here is what Intentos believes they meant. Here is the evidence for each requirement. Here is what it does not know. Here is what it suggests—but does not pretend the user requested. The user corrects it, confirms it, and exports a specification that performs better in a controlled test."

That is a much more defensible product story and a stronger technical demonstration.

---

## 16. Research sources and verification links

The following external references were checked while preparing this review. Product recommendations and performance claims should still be validated against the exact versions and hardware used by the team.

1. **Qwen3-1.7B model card (Hugging Face)** — model details and Apache 2.0 licence: <https://huggingface.co/Qwen/Qwen3-1.7B>
2. **Qwen3 model library (Ollama)** — available sizes and quantized model packages: <https://ollama.com/library/qwen3>
3. **Qwen3 8B on Ollama** — Q4_K_M package details and API example: <https://ollama.com/library/qwen3:8b>
4. **MLX-LM repository** — local inference and fine-tuning on Apple Silicon: <https://github.com/ml-explore/mlx-lm>
5. **MLX-LM LoRA/QLoRA documentation** — training workflow and supported configuration: <https://github.com/ml-explore/mlx-lm/blob/main/mlx_lm/LORA.md>
6. **Qwen3 local MLX instructions** — Qwen project's Apple Silicon guidance: <https://github.com/QwenLM/Qwen3/blob/main/docs/source/run_locally/mlx-lm.md>
7. **Chrome Offscreen API** — offscreen document permissions, lifecycle, and `USER_MEDIA` reason: <https://developer.chrome.com/docs/extensions/reference/api/offscreen>
8. **WhisperKit** — on-device speech recognition framework for Apple platforms: <https://github.com/argmaxinc/argmax-oss-swift>
9. **Wispr Flow** — public feature description for voice dictation, personal vocabulary, and AI/developer workflows: <https://wisprflow.ai/> and <https://wisprflow.ai/developers>
10. **MLH Hack Days event listing** — public event listing for HackDay TIU, Kolkata, 20 December 2026: <https://www.mlh.com/programs/hack-days/events>

### Source-plan sections reviewed

- Problem and positioning: source plan lines 5–26.
- Pros, cons, and target scope: lines 29–37.
- Local model, synthetic data, and fine-tuning plan: lines 39–48.
- Example input/output and JSON: lines 51–92.
- Architecture and runtime assumptions: lines 94–112.
- MVP features and stretch scope: lines 115–130.
- Sponsor claims and demo/evaluation: lines 132–153.


