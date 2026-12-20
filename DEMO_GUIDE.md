# Local demo

Use Node 22.12+ and npm. From the source root in PowerShell run

```powershell
npm ci
npm run build:runtime -w packages/renderer
npm run build
$env:INTENTOS_VOICE_URL="off"
npm start
```

Open http://127.0.0.1:5310/ and choose manual mode for a deterministic offline run. Optional local inference requires a separately installed Ollama with qwen3.5:4b or qwen3.5:2b. See research/RETRIEVAL.md for optional embeddings.

1. Enter “আমার দোকানের জন্য অ্যাপ চাই”. Pick stock, inspect the private plan and change to the product list. No customer data is needed.
2. Start a new request with “Bakery: Rye loaf ₹95, Seed roll ₹45”. Check the names and prices. Choose a direction, try shortlisting, download the ZIP and open index.html offline.
3. Try “A website with smooth cool scrolling”. Choose a behavior. Check site.json and the page in a browser with reduced motion both on and off.
4. Try an unrelated game. Inspect the plan and concept evidence. Dismiss an unwanted interpretation and check ENGINEERING.md. Unconfirmed terms are proposals.

Run npm run typecheck, npm test and npm run test:e2e with Chrome installed. For the separate edge app run npm --prefix worker ci, npm --prefix web ci, npm --prefix worker test, npm --prefix worker run typecheck, npm --prefix web run build and npm run edge:dry-run. Do not deploy or enable provider bindings for an offline rehearsal.

