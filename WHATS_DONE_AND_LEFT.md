## Live Studio follow-up (supersedes earlier Ollama availability notes)

Windows Ollama 0.40.24, qwen3.5:4b d8b0f5e9760c, 4096 context, GPU. Initial cold request fell back after 90 seconds. Warm-up reported 133.7 seconds load time. Windows deadline increased to 240 seconds, cold path not reverified. Fixed missing catalogue row and title crossing sentences. After warm-up a real Chrome journey passed via node --import tsx apps/studio/scripts/live-studio.ts with Studio running. Juniper Bakery preserved both INR prices and the purple exclusion in the brief. Shortlist and removal worked offline. One call, 315 input tokens, 310 output, 30.551 seconds model, 35.453 seconds total. Unrequested filtering and dynamic pricing suggestions remained pending. One demo, no 4B accuracy benchmark. Refresh the Studio page after starting Ollama.

# Windows engineering checkpoint

## Done

Preserved the supplied source and compared GitHub HEAD. Audited the two app paths. Added a licensed reference index, lexical retrieval, optional local dense retrieval and fusion, structured proposal review, help level controls, localized shop choices, billing plans, catalogue parsing, typed scroll settings, expanded ZIP evidence and selected skill context for model edits. Hardened Studio sessions, offline export checks, local MCP and remote provider selection. Added a frozen 210-request diagnostic. See ARCHITECTURE.md, BENCHMARKS.md and RESEARCH.md.

## Verification

The delivered ZIP is a Git source archive. It excludes dependencies, model weights, local projects and credentials. The app was built on Windows. Root workspace tests passed 311 cases with 7 skips and type checks completed. Chrome passed 31 renderer tests, 10 practice tests and 14 Studio tests including the downloaded offline catalogue and reduced-motion checks. Worker tests passed 98 cases. Wrangler dry-run completed without deployment. See BENCHMARKS.md for all evaluation arms, including the unsuccessful strict Qwen run. The offline hybrid found 23 of 168 concepts, unchanged from baseline, with three additional unmatched suggestions.

## Left

Read KNOWN_LIMITATIONS.md first. Prioritize multilingual false negatives and false positives with a fresh independent human-labelled split. Verify the actual Ollama 4B structured path, including recovery and corrections. Recheck offline browser tests, provider opt-in, and compatibility before release. No submission, deployment, paid use or real customer testing has occurred in this pass. Historical dates and deployment claims in older documents belong to the previous snapshot.

