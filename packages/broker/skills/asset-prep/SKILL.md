---
name: asset-prep
description: Pick, generate and validate the assets a deliverable needs (SVG court, sound effects, thumbnails) with provenance and licence recorded. Use when the output needs images, audio or media derived from user files.
license: original
metadata:
  intentos-scope: project
  intentos-domains: "*"
  intentos-tags: assets,images,audio,svg,thumbnail,provenance
  intentos-triggers: picture,sound,icon,clip,court
  intentos-mandatory: never
  intentos-depends: ""
  intentos-risk: low
  intentos-est-tokens: "350"
  intentos-latency-ms: "1500"
  intentos-cost: free_local
  intentos-origin: original
---

# Asset preparation

1. Assign one operation per needed asset and skip irrelevant tools.
2. Prefer original generated assets; record licence and origin for each.
3. Validate every asset (SVG safety, WAV header, ffprobe dimensions) before use.
4. Keep the user's original media unchanged.

