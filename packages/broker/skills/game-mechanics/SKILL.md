---
name: game-mechanics
description: Route a practice game into independent court geometry, physics and sound operations, and keep gameplay working with a disclosed fallback when an engine is missing. Use for badminton drills or other small browser games.
license: original
metadata:
  intentos-scope: project
  intentos-domains: game
  intentos-tags: game,physics,collision,court,sound,scoring
  intentos-triggers: practice,drill,rally,play
  intentos-mandatory: never
  intentos-depends: asset-prep
  intentos-risk: medium
  intentos-est-tokens: "480"
  intentos-latency-ms: "0"
  intentos-cost: free_local
  intentos-origin: original
---

# Game mechanics

1. Request court geometry, physics and sound as separate operations.
2. If a physics engine is missing, use the analytic shuttle trajectory and say so.
3. Test a deterministic hit, a miss and a reset.

