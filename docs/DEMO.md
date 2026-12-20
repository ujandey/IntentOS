# 90-second demo

## Before you start
- Run `npm run doctor`. Every line should say OK.
- Run `npm run build && npm run start` and open http://127.0.0.1:5310/. The badge at the top should read "qwen3.5:4b on this device".
- On a laptop browser, open https://intentos.piyushnitagartala.workers.dev/playtest/. Have the access code ready. It is `INTENTOS_OPERATOR_CODE` in `.env`.
- Keep a phone on the venue Wi-Fi or mobile data.

## The run

| Time | Do this | Say this |
|---|---|---|
| 0:00 | Ask someone nearby for a site idea, in their own words. Type it, or press "Speak instead". | "Say it however you like." |
| 0:10 | Press "Show me directions". | "It reads that on this laptop. No API fee." |
| 0:20 | Show the three directions. Pick the layout of one, then use Mix and match to take the type from another. | "Three different structures, with your content in all of them." |
| 0:35 | Make three edits: headings smaller, spacing up, motion off. Point at the model request counter. | "Three edits, zero model calls." |
| 0:45 | Press Test, then do the task in the preview. | "It checks the real interaction, not a picture of it." |
| 0:55 | Download the ZIP and open `index.html` with Wi-Fi off. Save something. | "A working site, offline." |
| 1:05 | Press "Can someone try this?" and upload the file on the Playtest host. Scan the QR code with a phone. The tester tries the task and taps "This confused me". | "Can another person actually use what AI built?" |
| 1:20 | On the host, press Analyse. Show the smallest fix, approve it, and watch the phone update. | "Cloudflare reads the note and the change goes live." |
| 1:25 | Open the receipt and "How this was built". Name one real limitation, for example that the model is unsure about Bengali notes and asks the host to confirm. | "This is where it is still weak." |
| 1:30 | End. | "Creativity shouldn't be pay-to-win." |

## If something fails
- **The model is slow or missing.** The studio falls back to manual mode by itself, and shows "manual". Keep going, because every edit and export still works.
- **Nothing works live.** Open the "Recorded run" in the studio. It is a real earlier export, labelled as a recording, from `apps/studio/examples/recorded-run/`.
- **No network for Playtest.** Show `docs/screenshots/live-*.png` and `apps/edge/docs/LIVE_RECEIPT.md`. Both come from a real run against workers.dev.
- **Workers AI quota is used up.** Playtest switches to the manual issue picker, labelled manual. The rest of the flow is unchanged.

