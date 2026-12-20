import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.APPROVE_CLOUD_EVAL !== "yes") throw new Error("Set APPROVE_CLOUD_EVAL=yes only after approving cloud processing and potential charges");
const base = process.env.EVAL_URL ?? "http://localhost:8787";
const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures");
const files = readdirSync(fixturesDir).filter((f) => !f.startsWith(".")).sort();

const totals = { engineIn: 0, engineOut: 0, neurons: 0, ms: 0 };
console.log(`# eval against ${base}, ${new Date().toISOString()}\n`);

for (const file of files) {
  const transcript = readFileSync(join(fixturesDir, file), "utf8");
  const started = performance.now();
  const res = await fetch(`${base}/api/refine`, {
    method: "POST",
    redirect: "error",
    headers: { "x-intentos-provider": "cloud", "content-type": "application/json" },
    body: JSON.stringify({ name: "eval", transcript }),
  });
  const ms = Math.round(performance.now() - started);
  if (!res.ok) {
    console.log(`## ${file}\nHTTP ${res.status}: ${await res.text()}\n`);
    continue;
  }
  const r = await res.json();
  const d = JSON.parse(res.headers.get("x-intentos-diagnostics") ?? "{}");
  totals.engineIn += r.tokens.engineIn;
  totals.engineOut += r.tokens.engineOut;
  totals.neurons += d.neurons ?? 0;
  totals.ms += ms;

  const hits = r.xqc.hits.map((h) => `${h.id} x${h.count}`).join(", ") || "none";
  console.log(`## ${file}`);
  console.log(`- language: ${r.language}; transcript unchanged: ${r.transcript === transcript}`);
  console.log(`- model: ${(d.sources ?? []).join(", ") || "none"}; attempts: ${d.attempts}; fallback: ${d.fallback}${d.failures?.length ? `; failures: ${d.failures.join(" | ")}` : ""}`);
  console.log(`- lexicon: ${hits} (total ${r.xqc.total})`);
  console.log(`- said ${r.said.length}, inferred ${r.inferred.length}, suggested ${r.suggested.length}, unknowns ${r.unknowns.length}; quotes dropped by guard: ${d.droppedQuotes}`);
  console.log(`- question: ${r.question ? `${r.question.text} [${r.question.options.join(" / ")}]` : "none"}`);
  console.log(`- tokens: raw ${r.tokens.raw}, refined ${r.tokens.refined}, saved ${r.tokens.saved} (${r.tokens.savedPct}%), engine in ${r.tokens.engineIn}, engine out ${r.tokens.engineOut}, neurons ${d.neurons ?? "n/a"}`);
  console.log(`- latency: ${ms} ms`);
  console.log(`- goal: ${r.goal}`);
  for (const k of ["said", "inferred"]) for (const e of r[k]) console.log(`  - ${k}: ${e.text} <- "${e.quote}"`);
  for (const s of r.suggested) console.log(`  - suggested: ${s}`);
  for (const u of r.unknowns) console.log(`  - unknown: ${u}`);
  console.log(`\nprompt:\n\n\`\`\`\n${r.prompt}\n\`\`\`\n`);
}

const n = files.length;
console.log(`## totals over ${n} fixtures`);
console.log(`- engine in ${totals.engineIn}, engine out ${totals.engineOut}, neurons ${totals.neurons.toFixed(1)} (mean ${(totals.neurons / n).toFixed(1)} per refine), mean latency ${Math.round(totals.ms / n)} ms`);

