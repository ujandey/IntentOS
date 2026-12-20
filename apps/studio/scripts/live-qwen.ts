import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createOllamaClient, probeOllama } from "../src/intent/ollama";
import { interpret } from "../src/intent/pipeline";

const CASES = [
  "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple",
  "bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho",
  "Make a website for Mira Tea, filter under ₹100",
  "make a site for the Riverbend Pottery Club open studio with schedule, what to bring and directions, people should rsvp",
  "make a 30 second video reel for my band",
];

const status = await probeOllama();
if (!status.chosen) {
  console.log(`BLOCKED: ${status.error ?? "qwen3.5:4b is not installed"}. Nothing was saved.`);
  process.exit(2);
}
const rows = [];
for (const raw of CASES) {
  let requests = 0;
  const t0 = performance.now();
  const r = await interpret(raw, { id: "live", revision: 0, client: createOllamaClient({ onRequest: () => requests++ }), model: status.chosen, digest: status.digest, signal: AbortSignal.timeout(120_000) });
  rows.push({
    raw,
    wallMs: Math.round(performance.now() - t0),
    requests,
    origin: r.brief.origin,
    domain: r.brief.domain,
    outsideRenderer: r.brief.outsideRenderer,
    language: r.brief.language,
    title: r.brief.title,
    avoid: r.brief.avoid.map((a) => a.text),
    mustHave: r.brief.mustHave.map((m) => m.text),
    notes: r.notes,
    attempts: r.attempts,
  });
  console.log(JSON.stringify(rows.at(-1)));
}
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../results");
mkdirSync(out, { recursive: true });
const f = join(out, `qwen-live-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(f, JSON.stringify({ model: status.chosen, digest: status.digest, ollama: status.version, rows }, null, 2));
console.log(`Saved ${f}`);

