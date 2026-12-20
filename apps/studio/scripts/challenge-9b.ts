import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SiteSpec } from "@intentos/contracts";
import { probeOllama } from "../src/intent/ollama";
import { createStudioApp } from "../src/server/app";
import { createBroker } from "../src/server/deps";
import { NUDGES } from "../src/shared/controls";
import { diffFields } from "../src/shared/edit";
import type { Project } from "../src/shared/project";

const RAW = "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple";
const EDITS = [
  { id: "headings-smaller", instruction: "make headings smaller", nudge: NUDGES.headingsSmaller },
  { id: "fixture-spacing-up", instruction: "increase fixture spacing", nudge: NUDGES.spacingUp },
  { id: "motion-off", instruction: "turn off motion", nudge: () => NUDGES.motionOff() },
] as const;

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "../results");
const status = await probeOllama();
if (!status.chosen) {
  console.log(`BLOCKED: no qwen3.5 model is available (${status.error ?? "not installed"}). Nothing was saved.`);
  process.exit(2);
}

const dataDir = mkdtempSync(join(tmpdir(), "intentos-9b-"));
const broker = await createBroker({ dataDir: join(dataDir, "broker"), allowRemote: false, budgetInr: 0 });
const s = await createStudioApp({ dataDir, port: 5319, broker });
const H = { host: "127.0.0.1:5319", origin: "http://127.0.0.1:5319", cookie: `intentos_session=${s.token}`, "content-type": "application/json" };
const call = async (method: "GET" | "POST" | "PATCH", url: string, payload?: unknown) => {
  const r = await s.app.inject({ method, url, payload: payload as never, headers: payload === undefined ? { ...H, "content-type": undefined as unknown as string } : H });
  return { status: r.statusCode, body: r.json() as Record<string, unknown> };
};

async function startProject(): Promise<Project> {
  const id = ((await call("POST", "/api/projects", { raw: RAW })).body.project as Project).id;
  await call("POST", `/api/projects/${id}/interpret`, { raw: RAW, mode: "manual" });
  for (let i = 0; i < 200; i++) {
    const p = await s.store.get(id);
    if (p.state === "choices") break;
    await new Promise((r) => setTimeout(r, 25));
  }
  const p = await s.store.get(id);
  return (await call("POST", `/api/projects/${id}/select`, { directionId: p.directions[0]!.direction.id })).body.project as Project;
}

const strip = (spec: SiteSpec) => ({ ...spec, id: "x", revision: 0 });
const a0 = await startProject();
const b0 = await startProject();
if (JSON.stringify(strip(a0.spec!)) !== JSON.stringify(strip(b0.spec!))) throw new Error("arms do not start from the same project");

const rows: Record<string, unknown>[] = [];
const started = new Date().toISOString();
let a = a0;
const tA = performance.now();
for (const e of EDITS) {
  const before = s.counters.modelRequests;
  const prev = a.spec!;
  const t0 = performance.now();
  const r = await call("PATCH", `/api/projects/${a.id}/spec`, { baseVersion: a.version, ops: e.nudge(a.spec!), label: e.instruction, source: "control" });
  if (r.status !== 200) throw new Error(`control edit failed: ${JSON.stringify(r.body)}`);
  a = r.body.project as Project;
  rows.push({ arm: "controls", edit: e.id, ok: true, wallMs: Math.round(performance.now() - t0), modelRequests: s.counters.modelRequests - before, feeInr: 0, prompt_eval_count: null, eval_count: null, total_duration_ns: null, changed: JSON.stringify(diffFields(prev, a.spec!).filter((c) => c.path !== "revision").map((c) => ({ path: c.path, value: c.after }))) });
}
const wallA = Math.round(performance.now() - tA);

let b = b0;
const tB = performance.now();
for (const e of EDITS) {
  const before = s.counters.modelRequests;
  const t0 = performance.now();
  const r = await call("POST", `/api/projects/${b.id}/model-edit`, { instruction: e.instruction });
  const at = r.body.attempt as Record<string, number | string | boolean | null> | undefined;
  if (r.status === 200) b = r.body.project as Project;
  else b = await s.store.get(b.id);
  rows.push({ arm: "model", edit: e.id, ok: r.status === 200, wallMs: Math.round(performance.now() - t0), modelRequests: s.counters.modelRequests - before, feeInr: 0, prompt_eval_count: at?.prompt_eval_count ?? null, eval_count: at?.eval_count ?? null, total_duration_ns: at?.total_duration ?? null, changed: r.status === 200 ? JSON.stringify(r.body.ops) : String(r.body.error ?? r.status) });
}
const wallB = Math.round(performance.now() - tB);

const changedA = diffFields(a0.spec!, a.spec!).filter((c) => c.path !== "revision");
const changedB = diffFields(b0.spec!, b.spec!).filter((c) => c.path !== "revision");
const pathsA = changedA.map((c) => c.path).sort();
const pathsB = changedB.map((c) => c.path).sort();
const finalA = await s.store.get(a.id);
const finalB = await s.store.get(b.id);
const goalA = finalA.checks.find((c) => c.id === "goal-replay")?.status ?? "unchecked";
const goalB = finalB.checks.find((c) => c.id === "goal-replay")?.status ?? "unchecked";
const summary = {
  label: "Live edit challenge (spec 9B). One run on one machine; a demo, not a benchmark.",
  startedAt: started,
  model: status.chosen,
  modelDigest: status.digest,
  ollamaVersion: status.version,
  config: { temperature: 0, num_ctx: 4096, num_predict: 256, think: false, stream: false },
  arms: {
    controls: { wallMs: wallA, modelRequests: rows.filter((r) => r.arm === "controls").reduce((n, r) => n + (r.modelRequests as number), 0), feeInr: 0, changed: changedA },
    model: { wallMs: wallB, modelRequests: rows.filter((r) => r.arm === "model").reduce((n, r) => n + (r.modelRequests as number), 0), feeInr: 0, changed: changedB, failures: rows.filter((r) => r.arm === "model" && !r.ok).length },
  },
  sameChangedFields: JSON.stringify(pathsA) === JSON.stringify(pathsB),
  sameValues: JSON.stringify(changedA) === JSON.stringify(changedB),
  contentPreserved: { controls: JSON.stringify(a.spec!.content) === JSON.stringify(a0.spec!.content), model: JSON.stringify(b.spec!.content) === JSON.stringify(b0.spec!.content) },
  interactionsUnaffected: { controls: goalA, model: goalB },
  feeNote: "Both arms ran on this device: ₹0 API fees each, so a percentage saving is not applicable.",
  userDecisionTime: "Not measured by this script (no human in the loop).",
  rows,
};
mkdirSync(outDir, { recursive: true });
const stamp = started.replace(/[:.]/g, "-");
writeFileSync(join(outDir, `9b-live-edit-${stamp}.json`), JSON.stringify(summary, null, 2));
const cols = ["arm", "edit", "ok", "wallMs", "modelRequests", "feeInr", "prompt_eval_count", "eval_count", "total_duration_ns", "changed"];
writeFileSync(join(outDir, `9b-live-edit-${stamp}.csv`), [cols.join(","), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? "")).join(","))].join("\n") + "\n");
console.log(JSON.stringify({ ...summary, rows: undefined }, null, 2));
console.log(`Saved results/9b-live-edit-${stamp}.json and .csv`);
await s.app.close();
await broker.dispose();

