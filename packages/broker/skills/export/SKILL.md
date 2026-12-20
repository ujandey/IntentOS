---
name: export
description: Package the finished project as a standalone bundle with DESIGN.md, tokens, BAN rules, checks, notices, receipt and a copyable next task. Use when the user downloads or hands off a project.
license: original
metadata:
  intentos-scope: project
  intentos-domains: "*"
  intentos-tags: export,handoff,zip,notices,receipt
  intentos-triggers: download,share,handoff,zip
  intentos-mandatory: never
  intentos-depends: ""
  intentos-risk: low
  intentos-est-tokens: "330"
  intentos-latency-ms: "800"
  intentos-cost: free_local
  intentos-origin: original
---

# Export

1. Include only redistributable assets; list blocked ones with the reason.
2. Include DESIGN.md, tokens.json, BAN.md, checks.json, notices and receipt.json.
3. Exclude credentials, raw prompts and private files by default.
4. End with a copyable next task that names paths and current evidence.

