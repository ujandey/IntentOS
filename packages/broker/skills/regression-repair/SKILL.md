---
name: regression-repair
description: Fix a reported defect by reproducing it, capturing a failing check, applying the smallest patch and rerunning the same and adjacent checks. Use when something that worked is broken or a check fails.
license: MIT (steps adapted from pstack by Lauren Tan, see vendor/pstack/LICENSE)
metadata:
  intentos-scope: project
  intentos-domains: "*"
  intentos-tags: fix,bug,regression,broken,repair,verify
  intentos-triggers: ruined,broke,undo,wrong,failing
  intentos-mandatory: tags:fix,bug,regression,broken
  intentos-depends: ""
  intentos-risk: medium
  intentos-est-tokens: "380"
  intentos-latency-ms: "0"
  intentos-cost: free_local
  intentos-origin: pstack@37a77f767cd0a409a746e00bff005f6a9166d218:skills/poteto-mode/playbooks/bug-fix.md
---

# Repair a regression

1. Reproduce the defect on the surface where it was seen.
2. Capture a check that fails because of it.
3. Apply the smallest patch the evidence justifies.
4. Rerun the same check and the adjacent checks.
5. Show the before and after output.

