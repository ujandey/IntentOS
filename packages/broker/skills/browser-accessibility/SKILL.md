---
name: browser-accessibility
description: Mandatory checks for any rendered page - keyboard reachability, semantic controls, contrast, no horizontal overflow at 360px, reduced motion and missing assets. Use for every website or slide export.
license: original
metadata:
  intentos-scope: project
  intentos-domains: tournament,shop,content,slides
  intentos-tags: accessibility,keyboard,contrast,mobile,overflow,reduced-motion
  intentos-triggers: phone,mobile,keyboard,screen-reader
  intentos-mandatory: domains:tournament,shop,content,slides
  intentos-depends: ""
  intentos-risk: low
  intentos-est-tokens: "300"
  intentos-latency-ms: "4000"
  intentos-cost: free_local
  intentos-origin: original
---

# Browser accessibility checks

1. Every action is reachable and operable with the keyboard, with a visible focus ring.
2. Controls are buttons, links or inputs, never clickable divs.
3. Text contrast meets 4.5:1, large text 3:1.
4. No horizontal overflow at 360px wide.
5. Motion stops when reduced motion is requested.
6. Every referenced image or sound exists.

