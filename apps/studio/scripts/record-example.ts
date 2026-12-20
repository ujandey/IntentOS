import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { createStudioApp } from "../src/server/app";
import { createBroker } from "../src/server/deps";
import { RECORDED_MD, RECORDING_FILE, sha256, type Recording } from "../src/server/recorded";
import type { CheckResult, Project } from "../src/shared/project";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../examples/recorded-run");
const REQUEST = "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple";
const PORT = 5310;
const HOST = `127.0.0.1:${PORT}`;

const data = await mkdtemp(join(tmpdir(), "intentos-record-"));
const broker = await createBroker({ dataDir: join(data, "broker"), allowRemote: false, budgetInr: 0 });
const studio = await createStudioApp({
  dataDir: data,
  port: PORT,
  broker,
  probe: async () => ({ reachable: false, version: null, models: [], chosen: null, alternatives: [], digest: null, capabilities: [], contextLength: null, error: "manual mode for the recording", checkedAt: new Date().toISOString() }),
  chatClient: () => ({
    chat: () => Promise.reject(new Error("the recording runs in manual mode and never calls a model")),
  }),
});
const headers = { host: HOST, origin: `http://${HOST}`, cookie: `intentos_session=${studio.token}` };
async function call(method: "GET" | "POST" | "PATCH", url: string, payload?: unknown) {
  const res = await studio.app.inject({ method, url, payload: payload as never, headers: { ...headers, ...(payload !== undefined ? { "content-type": "application/json" } : {}) } });
  if (res.statusCode >= 300) throw new Error(`${method} ${url} returned ${res.statusCode}: ${res.body.slice(0, 300)}`);
  return res;
}
const steps: string[] = [];
try {
  const created = (await call("POST", "/api/projects", { raw: REQUEST })).json().project as Project;
  await call("POST", `/api/projects/${created.id}/interpret`, { raw: REQUEST, mode: "manual" });
  let p = created;
  for (let i = 0; i < 200; i++) {
    p = await studio.store.get(created.id);
    if (p.state !== "interpreting" && p.state !== "draft") break;
    await new Promise((r) => setTimeout(r, 25));
  }
  if (p.state !== "choices") throw new Error(`interpretation ended in state ${p.state}`);
  steps.push(`Read the request with keyword rules (manual mode): "${p.brief!.title}", rules: ${[...p.brief!.mustHave, ...p.brief!.avoid].map((r) => r.text).join(", ")}.`);
  steps.push(`Made ${p.directions.length} directions: ${p.directions.map((d) => d.direction.name).join(", ")}.`);
  for (const q of p.questions) {
    p = (await call("POST", `/api/projects/${p.id}/answer`, { questionId: q.id, optionId: null })).json().project;
    steps.push(`Question "${q.text}": Choose for me.`);
  }
  const pick = p.directions[2] ?? p.directions[0]!;
  p = (await call("POST", `/api/projects/${p.id}/select`, { directionId: pick.direction.id })).json().project;
  steps.push(`Chose "${pick.direction.name}". State after checks: ${p.state}.`);
  const density = p.spec!.tokens.density;
  p = (await call("PATCH", `/api/projects/${p.id}/spec`, { baseVersion: p.version, ops: [{ path: "tokens.density", value: density >= 0.8 ? 0.3 : 0.8 }], label: "Spacing", source: "control" })).json().project;
  p = (await call("PATCH", `/api/projects/${p.id}/spec`, { baseVersion: p.version, ops: [{ path: "tokens.motion", value: "none" }], label: "Motion: Off", source: "control" })).json().project;
  const fix = (await call("POST", `/api/projects/${p.id}/correct`, { text: "you ruined the spacing, undo just that" })).json();
  p = fix.project;
  steps.push(`Two control edits (spacing, motion off), then "you ruined the spacing, undo just that": ${fix.resolution.label ?? fix.resolution.kind}. Spacing back to ${p.spec!.tokens.density}, motion still ${p.spec!.tokens.motion}.`);
  const zip = await call("GET", `/api/projects/${p.id}/export.zip`);
  const files = unzipSync(new Uint8Array(zip.rawPayload));
  p = await studio.store.get(p.id);
  if (p.ledger.modelRequests !== 0) throw new Error("a model request was made during a manual recording");
  steps.push(`Exported the ZIP: ${Object.keys(files).length} files, ${zip.rawPayload.byteLength} bytes. Model requests: ${p.ledger.modelRequests}.`);

  await mkdir(out, { recursive: true });
  for (const name of await readdir(out)) await rm(join(out, name), { recursive: true, force: true });
  const hashes: Record<string, string> = {};
  for (const [name, bytes] of Object.entries(files)) {
    if (name.includes("..") || name.startsWith("/")) throw new Error(`unsafe path in ZIP: ${name}`);
    const f = join(out, name);
    await mkdir(dirname(f), { recursive: true });
    await writeFile(f, bytes);
    hashes[name] = sha256(bytes);
  }
  const checks = (JSON.parse(strFromU8(files["checks.json"]!)) as { checks: CheckResult[] }).checks;
  const count = (s: CheckResult["status"]) => checks.filter((c) => c.status === s).length;
  const recordedAt = new Date().toISOString();
  const recording: Recording = {
    format: "intentos.recorded-run.v1",
    recordedAt,
    mode: "manual",
    command: "npm run record-example -w apps/studio",
    request: REQUEST,
    steps,
    goal: p.goal,
    checks: { pass: count("pass"), fail: count("fail"), unchecked: count("unchecked") },
    files: hashes,
  };
  await writeFile(join(out, RECORDING_FILE), JSON.stringify(recording, null, 2) + "\n");
  await writeFile(
    join(out, RECORDED_MD),
    [
      "# Recorded run",
      "",
      "A real export made by the IntentOS studio, kept so a demo can recover if the live model is not available. Do not edit these files by hand; run the command again instead.",
      "",
      `- date: ${recordedAt}`,
      "- mode: manual (keyword rules, no model; Ollama was not contacted)",
      `- command: ${recording.command}`,
      `- request: "${REQUEST}"`,
      `- checks: ${recording.checks.pass} pass, ${recording.checks.fail} fail, ${recording.checks.unchecked} not run`,
      "",
      "## Steps",
      "",
      ...steps.map((s, i) => `${i + 1}. ${s}`),
      "",
      "## Checks from checks.json",
      "",
      "| id | status | detail |",
      "| --- | --- | --- |",
      ...checks.map((c) => `| ${c.id} | ${c.status === "unchecked" ? "not run" : c.status} | ${c.detail.replace(/\|/g, "/").replace(/\n/g, " ")} |`),
      "",
      "The main action was not tried in a browser during this recording, so user-test is not run. The browser suite (npm run test:e2e) tries it for real.",
      "",
      "File hashes are in recording.json. The studio compares them before showing this run.",
      "",
    ].join("\n"),
  );
  console.log(`Recorded ${Object.keys(files).length} files into ${out}`);
  for (const s of steps) console.log(`- ${s}`);
} finally {
  await studio.app.close();
  await broker.dispose();
  await rm(data, { recursive: true, force: true });
}

