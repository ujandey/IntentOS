---
name: context-trimming
description: Keep model context small and faithful - stable instructions first, the user change last, long observations stored by digest, older successes compacted, failing assertions kept verbatim. Use when logs or catalogues are large.
license: original
metadata:
  intentos-scope: session
  intentos-domains: "*"
  intentos-tags: context,budget,logs,compaction,tokens
  intentos-triggers: long,large,logs,overflow
  intentos-mandatory: never
  intentos-depends: ""
  intentos-risk: low
  intentos-est-tokens: "260"
  intentos-latency-ms: "0"
  intentos-cost: free_local
  intentos-origin: original
---

# Context trimming

1. Put stable instructions first and the user's latest change last.
2. Replace long observations with a digest handle and keep the lines that matter.
3. Keep the latest errors in full; compact older successes to counts with handles.
4. Never drop code, quotes, units, schemas, locks, paths or failing assertions.

