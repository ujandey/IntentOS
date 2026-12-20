# Website tailor

When a request is about building a website, the refiner adds a tailored, phased build plan to the prompt and shows the user three design directions to choose from. Everything is deterministic and needs no model call, so it also works in the Rules engine.

## Flow

1. `detectWebIntent` (English, Hinglish, Hindi and Bengali cues) decides whether the request is a website.
2. `rankDirections` scores the 9 directions in `shared/tailor/catalog.ts` against the request words, mood (dark/light, calm/loud), "fast/simple" constraints, colour bans ("no purple") and, if given, a reference. Confidence is a keyword heuristic mapped to 12–96. It is not a probability.
3. The UI (`web/src/tailor/TailorPanel.tsx`) shows 3 looks: the two best fits and one contrasting pick. Each look is a live CSS/SVG sketch with the user's site name. It does not name any libraries. "Show me others" pages through the rest.
4. A reference can be either:
   - an image, measured on the device and never uploaded (`readImage.ts`)
   - a link. `POST /api/reference` reads the page source for colours, fonts, libraries and topic. It only reads public hosts, re-checks every redirect, caps at 600 KB and times out after 6 s. Pinterest and Instagram pages are flagged, and a screenshot is suggested. Figma links are never fetched.
5. Figma: Connect or No thanks. If the user connects, they choose:
   - "Let the builder do it": the agent runs `claude mcp add`, and the user clicks Allow access once in the browser.
   - "I'll do it myself": copyable steps.
   The frame link goes into Phase 1, along with the roughly 20 calls a month limit on free seats.
6. `selectSkills` picks only what the chosen direction and request need. For example:
   - no Vanta for lightweight requests
   - no React Bits for Vue, Svelte or plain HTML (GSAP or CSS equivalents instead)
   - no motion libraries for "no animations"
   - Emil Kowalski sub-skills by need (break-ui for forms and shops, gestures for carousels)
7. `composePlan` writes the phases:
   - Phase 0: tools
   - Phase 1: understand the Figma file and reference, `/impeccable init`
   - Phase 2: structure and copy
   - Phase 3: tokens and type (light directions are flipped to a night palette when the user asks for dark)
   - Phase 4: sourced motion, with install lines and docs URLs
   - Phase 5: the Playwright see, break and fix loop at 390, 768 and 1440
   - Phase 6: Impeccable detect, critique, audit and polish
   - Done when: the acceptance checks
8. The kit gains `skills.md`, `.mcp.json` (Playwright, plus Figma when chosen), `DESIGN-DIRECTION.md` and `setup-tools.sh`.

Choices re-cut the prompt and kit in the browser instantly (`applyTailor`, `tailorKit`). There are no extra network calls.

## Sources

The facts were read from each project's README on 2026-12-20:
- Taste Skill
- React Bits
- Emil Kowalski skills
- Impeccable
- Playwright MCP
- Lenis
- GSAP skills
- Vanta
- Figma MCP docs

When install commands or component names change, update `catalog.ts`. No third-party code is vendored. The prompt tells the user's own agent to install these tools.

## Tests

- `worker/test/tailor.test.ts` covers intent, needs, ranking, bans, skill selection, plan content, Figma, references, SSRF guards and the refine integration.
- The router test covers the `/api/reference` consent and validation.

