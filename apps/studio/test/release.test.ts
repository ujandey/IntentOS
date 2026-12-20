import { cp, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { defaultAdapters, createBroker } from "@intentos/broker";
import type { Receipt } from "@intentos/contracts";
import { ollamaBase } from "../src/intent/ollama";
import { buildReceipt, receiptSteps } from "../src/server/receipt";
import { emptyModel, features, suggestOrder, updatePairwise } from "../src/shared/preference";
import type { Project } from "../src/shared/project";
import { FAKE_QWEN, makeApp, scripted, waitFor } from "./helpers";

const TOURNAMENT = "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple.";
const WIRE = JSON.stringify({ language: "en", deliverable: "website", siteKind: "tournament", title: "Model Title That Must Not Win", audience: "Students", goal: "Follow the fixtures", mustHave: ["Show fixtures"], avoid: ["purple"], style: ["night"], interactions: ["save"], questions: [], assumptions: [] });
const CLOSED_PORT = "http://127.0.0.1:5319";

type App = Awaited<ReturnType<typeof makeApp>>;

async function interpretManual(s: App, raw = TOURNAMENT) {
  const id = (await s.call("POST", "/api/projects", { raw })).json().project.id as string;
  expect((await s.call("POST", `/api/projects/${id}/interpret`, { raw, mode: "manual" })).status).toBe(202);
  const p = await waitFor(() => s.store.get(id), (p) => p.state !== "interpreting" && p.state !== "draft");
  return { id, p };
}

async function selectFirst(s: App, id: string, p: Project, i = 0): Promise<Project> {
  const r = await s.call("POST", `/api/projects/${id}/select`, { directionId: p.directions[i]!.direction.id });
  expect(r.status, r.res.body).toBe(200);
  return r.json().project;
}

function runtimeEvents(p: Project, opts: { emitAction: boolean }) {
  const rev = p.spec!.revision;
  const target = p.goal!.kind === "saved" ? p.goal!.targetId : "m1";
  const ev = (seq: number, e: object) => ({ seq, t: seq * 100, revision: rev, viewport: "wide", ...e });
  return [
    ev(0, { type: "task_start" }),
    ev(1, { type: "target_selected", componentId: `action:save-match:${target}`, outcome: "hit" }),
    ...(opts.emitAction ? [ev(2, { type: "action", componentId: `action:save-match:${target}`, action: "save", targetId: target })] : []),
    ev(3, { type: "goal_reached" }),
  ];
}

function zipFiles(res: { res: { rawPayload: Buffer } }) {
  return unzipSync(new Uint8Array(res.res.rawPayload));
}

describe("Ollama absent", () => {
  it("probes a closed port, reports manual mode and still creates, edits and exports", async () => {
    const s = await makeApp({ probe: undefined, ollamaBase: CLOSED_PORT });
    const st = (await s.call("GET", "/api/status")).json();
    expect(st.ollama.reachable).toBe(false);
    expect(st.mode).toBe("manual");
    expect(st.ollama.error).toContain("127.0.0.1:5319");
    const id = (await s.call("POST", "/api/projects", { raw: TOURNAMENT })).json().project.id;
    await s.call("POST", `/api/projects/${id}/interpret`, { raw: TOURNAMENT, mode: "auto" });
    const p = await waitFor(() => s.store.get(id), (p) => p.state === "choices");
    expect(p.brief!.origin).toBe("manual");
    let cur = await selectFirst(s, id, p);
    cur = (await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: cur.version, ops: [{ path: "title", value: "Offline Smash" }], label: "Title", source: "content" })).json().project;
    expect(cur.spec!.title).toBe("Offline Smash");
    const files = zipFiles(await s.call("GET", `/api/projects/${id}/export.zip`));
    expect(strFromU8(files["index.html"]!)).toContain("Offline Smash");
    expect(JSON.parse(strFromU8(files["receipt.json"]!)).modelRequests).toBe(0);
    expect(s.counters.modelRequests).toBe(0);
  });
  it("only accepts a loopback Ollama address", () => {
    expect(ollamaBase(undefined)).toBe("http://127.0.0.1:11434");
    expect(ollamaBase("http://127.0.0.1:5319")).toBe("http://127.0.0.1:5319");
    expect(() => ollamaBase("http://example.com:11434")).toThrow(/127\.0\.0\.1/);
    expect(() => ollamaBase("https://127.0.0.1:11434")).toThrow();
  });
});

describe("interaction verification", () => {
  it("a runtime that never emits the save action fails verification; fixing it shows a new pass", async () => {
    const s = await makeApp();
    const { id, p } = await interpretManual(s);
    const sel = await selectFirst(s, id, p);
    const broken = (await s.call("POST", `/api/projects/${id}/test`, { revision: sel.spec!.revision, events: runtimeEvents(sel, { emitAction: false }) })).json().project as Project;
    expect(broken.lastTest!.passed).toBe(false);
    expect(broken.lastTest!.reducerVerified).toBe(false);
    expect(broken.checks.find((c) => c.id === "user-test")!.status).toBe("fail");
    expect(broken.state).toBe("needs-review");
    const fixed = (await s.call("POST", `/api/projects/${id}/test`, { revision: sel.spec!.revision, events: runtimeEvents(sel, { emitAction: true }) })).json().project as Project;
    expect(fixed.lastTest!.passed).toBe(true);
    expect(Date.parse(fixed.lastTest!.at)).toBeGreaterThanOrEqual(Date.parse(broken.lastTest!.at));
    expect(fixed.checks.find((c) => c.id === "user-test")!.status).toBe("pass");
  });

  it("a goal that points at nothing fails the reducer replay and the test; re-deriving the goal passes", async () => {
    const s = await makeApp();
    const { id, p } = await interpretManual(s);
    const sel = await selectFirst(s, id, p);
    const file = join(s.dir, "projects", id, "project.json");
    const disk = JSON.parse(await readFile(file, "utf8")) as Project;
    disk.goal = { ...disk.goal!, targetId: "m-missing" } as Project["goal"];
    await writeFile(file, JSON.stringify(disk));
    const faulty = (await s.call("POST", `/api/projects/${id}/test`, { revision: sel.spec!.revision, events: runtimeEvents(sel, { emitAction: true }) })).json().project as Project;
    expect(faulty.lastTest!.passed).toBe(false);
    expect(faulty.checks.find((c) => c.id === "goal-replay")!.status).toBe("fail");
    expect(faulty.state).toBe("needs-review");
    const rebuilt = (await s.call("PUT", `/api/projects/${id}/brief`, { baseVersion: faulty.version, goal: faulty.brief!.goal })).json().project as Project;
    expect(rebuilt.goal!.kind === "saved" && rebuilt.goal!.targetId).not.toBe("m-missing");
    expect(rebuilt.checks.find((c) => c.id === "goal-replay")!.status).toBe("pass");
    const pass = (await s.call("POST", `/api/projects/${id}/test`, { revision: rebuilt.spec!.revision, events: runtimeEvents(rebuilt, { emitAction: true }) })).json().project as Project;
    expect(pass.lastTest!.passed).toBe(true);
    expect(pass.checks.find((c) => c.id === "user-test")!.status).toBe("pass");
  });
});

describe("cancel and late responses", () => {
  const late = (ms: number, counter = { n: 0 }) => ({
    counter,
    chat: async () => {
      counter.n++;
      await new Promise((r) => setTimeout(r, ms));
      return { content: WIRE, model: "qwen3.5:4b", wallMs: ms, done_reason: "stop", prompt_eval_count: 1, eval_count: 1, load_duration: 1, total_duration: 1, prompt_eval_duration: 1, eval_duration: 1 };
    },
  });

  it("cancel returns at once even when the model ignores the abort, and its late answer never lands", async () => {
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: () => late(250) });
    const id = (await s.call("POST", "/api/projects", { raw: TOURNAMENT })).json().project.id;
    const run = (await s.call("POST", `/api/projects/${id}/interpret`, { raw: TOURNAMENT, mode: "auto" })).json();
    await new Promise((r) => setTimeout(r, 30));
    await s.call("POST", `/api/runs/${run.runId}/cancel`, {});
    const stopped = await waitFor(() => s.store.get(id), (p) => p.state !== "interpreting", 150);
    expect(stopped.lastError).toMatch(/Stopped/);
    expect(stopped.brief).toBeNull();
    await new Promise((r) => setTimeout(r, 350));
    const after = await s.store.get(id);
    expect(after.brief).toBeNull();
    expect(after.ledger.attempts.at(-1)!.error).toBe("cancelled");
  });

  it("a slower older run never overwrites a newer run and the direction the user then chose", async () => {
    let call = 0;
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: () => (call++ === 0 ? late(300) : scripted([WIRE])) });
    const id = (await s.call("POST", "/api/projects", { raw: TOURNAMENT })).json().project.id;
    await s.call("POST", `/api/projects/${id}/interpret`, { raw: TOURNAMENT, mode: "auto" });
    await new Promise((r) => setTimeout(r, 20));
    await s.call("POST", `/api/projects/${id}/interpret`, { raw: TOURNAMENT, mode: "manual" });
    const ready = await waitFor(() => s.store.get(id), (p) => p.state === "choices", 250);
    expect(ready.brief!.origin).toBe("manual");
    const chosen = await selectFirst(s, id, ready, 1);
    await new Promise((r) => setTimeout(r, 400));
    const after = await s.store.get(id);
    expect(after.brief!.origin).toBe("manual");
    expect(after.brief!.title).not.toBe("Model Title That Must Not Win");
    expect(after.selectedId).toBe(chosen.selectedId);
    expect(after.spec).toEqual(chosen.spec);
    expect(s.bus.history(id).some((e) => e.phase === "interpret.done" && e.outcome === "stale")).toBe(true);
  });
});

describe("receipt states", () => {
  it("zero runs: says nothing ran", async () => {
    const s = await makeApp();
    const id = (await s.call("POST", "/api/projects", { raw: "" })).json().project.id;
    const r = (await s.call("GET", `/api/projects/${id}/receipt`)).json().receipt;
    expect(r.nothingRan).toBe(true);
    expect(r.note).toMatch(/Nothing has run/);
    expect(r.ran).toEqual([]);
    expect(r.modelRequests).toBe(0);
    expect(r.summary).toMatchObject({ toolSteps: 0, failed: 0, missing: 0, cancelled: 0, cached: 0 });
  });

  it("missing tools: every step is marked missing and the gap is listed as unknown", async () => {
    const dir = await mkdtemp(join(tmpdir(), "intentos-missing-"));
    const s = await makeApp({ broker: await createBroker({ dataDir: join(dir, "broker"), allowRemote: false, budgetInr: 0, adapters: () => [] }) }, dir);
    const { id, p } = await interpretManual(s);
    await selectFirst(s, id, p);
    const r = (await s.call("GET", `/api/projects/${id}/receipt`)).json().receipt;
    const steps = r.ran.filter((x: { what: string }) => x.what === "court" || x.what === "sound");
    expect(steps).toHaveLength(2);
    for (const x of steps) expect(x.status).toBe("missing");
    expect(r.summary.missing).toBe(2);
    expect(r.unknown.join(" ")).toMatch(/no tool on this device/);
  });

  it("failed step: a tool that errors is marked failed and the site still exports", async () => {
    const dir = await mkdtemp(join(tmpdir(), "intentos-failed-"));
    const broker = await createBroker({
      dataDir: join(dir, "broker"),
      allowRemote: false,
      budgetInr: 0,
      adapters: (ctx) =>
        defaultAdapters(ctx).map((r) =>
          r.adapter.manifest.id === "sfx-wav.procedural"
            ? { ...r, adapter: { ...r.adapter, execute: async () => ({ ok: false as const, error: "synth fault injected by the test", usage: { wallMs: 1, modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null }, retryable: false, ambiguousBilling: false }) } }
            : r,
        ),
    });
    const s = await makeApp({ broker }, dir);
    const { id, p } = await interpretManual(s);
    await selectFirst(s, id, p);
    const r = (await s.call("GET", `/api/projects/${id}/receipt`)).json().receipt;
    const sound = r.ran.find((x: { what: string }) => x.what === "sound");
    expect(sound.status).toBe("failed");
    expect(sound.notes.join(" ")).toMatch(/synth fault injected/);
    expect(r.summary.failed).toBe(1);
    expect((await s.call("GET", `/api/projects/${id}/export.zip`)).status).toBe(200);
  });

  it("cached step: a second project with the same court reuses the earlier result", async () => {
    const s = await makeApp();
    const a = await interpretManual(s);
    await selectFirst(s, a.id, a.p);
    const b = await interpretManual(s);
    await selectFirst(s, b.id, b.p);
    const r = (await s.call("GET", `/api/projects/${b.id}/receipt`)).json().receipt;
    expect(r.ran.find((x: { what: string }) => x.what === "court").status).toBe("cached");
    expect(r.summary.cached).toBeGreaterThanOrEqual(1);
    await s.call("GET", `/api/projects/${b.id}/export.zip`);
    const again = (await s.call("GET", `/api/projects/${b.id}/receipt`)).json().receipt;
    expect(again.ran.some((x: { status: string; how: string }) => x.status === "cached" && /made earlier for this project/.test(x.how))).toBe(true);
  });

  it("cancelled run: the cancelled model attempt is counted as cancelled, not failed", async () => {
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: () => scripted(["hang"]) });
    const id = (await s.call("POST", "/api/projects", { raw: TOURNAMENT })).json().project.id;
    const run = (await s.call("POST", `/api/projects/${id}/interpret`, { raw: TOURNAMENT })).json();
    await new Promise((r) => setTimeout(r, 30));
    await s.call("POST", `/api/runs/${run.runId}/cancel`, {});
    await waitFor(() => s.store.get(id), (p) => p.state !== "interpreting");
    const r = (await s.call("GET", `/api/projects/${id}/receipt`)).json().receipt;
    expect(r.nothingRan).toBe(false);
    expect(r.summary.cancelled).toBe(1);
    expect(r.summary.modelFailures).toBe(0);
    expect(r.modelAttempts[0].status).toBe("cancelled");
  });

  it("slower and more expensive runs are flagged against the previous run of the same step", () => {
    const decision = { requestId: "court", chosen: "court-svg.mcp", considered: [], explanation: "court-svg.mcp on this device" };
    const rc = (wallMs: number, feeInr: number | null, extra: Partial<Receipt> = {}): Receipt => ({ runId: "r", requestId: "court", decision, outcome: "ok", artifacts: [], usage: { wallMs, modelRequests: 0, remoteRequests: 0, feeInr, tokensIn: null, tokensOut: null }, leftDevice: [], limitations: [], ...extra });
    const steps = receiptSteps([rc(100, 0), rc(400, 2), rc(90, null), rc(5, 0, { limitations: ["Reused cached output of court-svg.mcp for an unchanged input digest."] }), rc(0, 0, { outcome: "cancelled" })]);
    expect(steps.map((x) => x.status)).toEqual(["ok", "ok", "ok", "cached", "cancelled"]);
    expect(steps[0]!.slower).toBeNull();
    expect(steps[1]!.slower).toBe("Took 400 ms; the previous court run took 100 ms.");
    expect(steps[1]!.moreExpensive).toBe("Cost ₹2; the previous court run cost ₹0.");
    expect(steps[2]!.slower).toBeNull();
    expect(steps[2]!.moreExpensive).toBeNull();
    expect(steps[3]!.slower).toBeNull();
  });

  it("an unknown fee makes the total unknown instead of zero", async () => {
    const s = await makeApp();
    const { id, p } = await interpretManual(s);
    await selectFirst(s, id, p);
    const proj = await s.store.get(id);
    proj.ledger.receipts[0]!.usage.feeInr = null;
    const r = buildReceipt(proj, false);
    expect(r.cost.apiFeesInr).toBeNull();
    expect(r.unknown.join(" ")).toMatch(/fee for at least one step is unknown/);
  });
});

describe("no credential leaks", () => {
  it("the session token never appears in the ZIP, logs, events or files on disk", async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const s = await makeApp({ logger: { stream, level: "trace" } });
    const { id, p } = await interpretManual(s);
    await selectFirst(s, id, p);
    const zips = [await s.call("GET", `/api/projects/${id}/export.zip`), await s.call("GET", `/api/projects/${id}/export.zip?sanitized=1`)];
    await s.call("GET", `/api/projects/${id}/public-spec`);
    await s.call("GET", `/api/projects/${id}/context`);
    expect(lines.length).toBeGreaterThan(5);
    const log = lines.join("");
    expect(log).toContain("/export.zip");
    expect(log.includes(s.token)).toBe(false);
    expect(log).not.toMatch(/intentos_session=/);
    for (const z of zips) for (const [name, bytes] of Object.entries(zipFiles(z))) expect(strFromU8(bytes, true).includes(s.token), name).toBe(false);
    expect(JSON.stringify(s.bus.history()).includes(s.token)).toBe(false);
    const walk = async (d: string): Promise<string[]> => (await Promise.all((await readdir(d, { withFileTypes: true })).map((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])))).flat();
    for (const f of await walk(s.dir)) expect((await readFile(f)).includes(s.token), f).toBe(false);
  });
});

describe("malformed project files", () => {
  it("reports damaged files instead of crashing, and restores the last good version", async () => {
    const s = await makeApp();
    const good = await interpretManual(s);
    await selectFirst(s, good.id, good.p);
    const dir = join(s.dir, "projects", good.id);
    await writeFile(join(dir, "project.json"), "{ this is not json");
    const other = (await s.call("POST", "/api/projects", { raw: "x" })).json().project.id;
    const raw = JSON.parse(await readFile(join(s.dir, "projects", other, "project.json"), "utf8"));
    delete raw.ledger;
    await writeFile(join(s.dir, "projects", other, "project.json"), JSON.stringify(raw));
    for (const id of [good.id, other]) {
      const r = await s.call("GET", `/api/projects/${id}`);
      expect(r.status).toBe(422);
      expect(r.json().error).toMatch(/damaged/);
      expect((await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: 0, ops: [{ path: "title", value: "x" }], label: "x", source: "content" })).status).toBe(422);
      expect((await s.call("GET", `/api/projects/${id}/export.zip`)).status).toBe(422);
    }
    const list = (await s.call("GET", "/api/projects")).json();
    expect(list.projects).toHaveLength(0);
    expect(list.broken.map((b: { id: string }) => b.id).sort()).toEqual([good.id, other].sort());
    expect(list.broken.find((b: { id: string }) => b.id === good.id).problem).toMatch(/not valid JSON/);
    expect(list.broken.find((b: { id: string }) => b.id === other).problem).toMatch(/run ledger/);
    expect((await s.call("GET", "/api/status")).status).toBe(200);

    const rec = await s.call("POST", `/api/projects/${good.id}/recover`, {});
    expect(rec.status).toBe(200);
    expect(rec.json().project.spec).not.toBeNull();
    expect((await s.call("GET", `/api/projects/${good.id}`)).status).toBe(200);
    expect((await readdir(dir)).some((n) => n.startsWith("project.damaged-"))).toBe(true);
    expect((await s.call("POST", `/api/projects/${good.id}/recover`, {})).status).toBe(409);
  });

  it("a project file whose id does not match its folder is refused", async () => {
    const s = await makeApp();
    const a = (await s.call("POST", "/api/projects", { raw: "a" })).json().project;
    const b = (await s.call("POST", "/api/projects", { raw: "b" })).json().project;
    await writeFile(join(s.dir, "projects", a.id, "project.json"), JSON.stringify(b));
    expect((await s.call("GET", `/api/projects/${a.id}`)).status).toBe(422);
  });
});

describe("real user record", () => {
  it("starts empty, needs consent, and goes into the ZIP only when ticked", async () => {
    const s = await makeApp();
    const { id, p } = await interpretManual(s);
    expect(p.userRecord ?? null).toBeNull();
    await selectFirst(s, id, p);
    const entry = { request: "A site that shows our fixtures", feedback: "Hard to find the save button", change: "Made the save label visible", includeInExport: true };
    expect((await s.call("PUT", `/api/projects/${id}/user-record`, { ...entry, consent: false })).status).toBe(422);
    expect((await s.call("PUT", `/api/projects/${id}/user-record`, { ...entry, consent: false, includeInExport: false })).status).toBe(422);
    const notTicked = await s.call("PUT", `/api/projects/${id}/user-record`, { ...entry, consent: true, includeInExport: false });
    expect(notTicked.status).toBe(200);
    expect(notTicked.json().project.userRecord.feedback).toBe(entry.feedback);
    let files = zipFiles(await s.call("GET", `/api/projects/${id}/export.zip`));
    expect(Object.keys(files)).not.toContain("USER_RECORD.md");
    expect(strFromU8(files["NOTICES.md"]!)).toContain("No real-user notes are included.");

    await s.call("PUT", `/api/projects/${id}/user-record`, { ...entry, consent: true });
    files = zipFiles(await s.call("GET", `/api/projects/${id}/export.zip`));
    const md = strFromU8(files["USER_RECORD.md"]!);
    for (const t of [entry.request, entry.feedback, entry.change]) expect(md).toContain(t);
    expect(md).toMatch(/not an endorsement by any event, venue or organiser/);
    expect(md).toMatch(/consent: given/);
    expect(strFromU8(files["NOTICES.md"]!)).toContain("USER_RECORD.md");
    const san = zipFiles(await s.call("GET", `/api/projects/${id}/export.zip?sanitized=1`));
    expect(Object.keys(san)).not.toContain("USER_RECORD.md");

    const del = await s.call("DELETE", `/api/projects/${id}/user-record`);
    expect(del.json().project.userRecord).toBeNull();
    expect(Object.keys(zipFiles(await s.call("GET", `/api/projects/${id}/export.zip`)))).not.toContain("USER_RECORD.md");
  });
});

describe("context inspector", () => {
  it("reflects the current project: skills with reasons, bytes, estimates and a digest retrieval", async () => {
    const s = await makeApp();
    const { id, p } = await interpretManual(s);
    const before = (await s.call("GET", `/api/projects/${id}/context`)).json().context;
    expect(before.skills.available.length).toBeGreaterThanOrEqual(8);
    expect(before.skills.loaded.length).toBeGreaterThan(0);
    for (const k of before.skills.loaded) expect(k.reason.length).toBeGreaterThan(10);
    expect(before.skills.tags.map((t: { tag: string }) => t.tag)).toEqual(expect.arrayContaining(["export", "compare", "exclusions", "loud"]));
    expect(before.estimatedTokens.label).toMatch(/estimate/);
    expect(before.measured.promptTokens).toBeNull();
    expect(before.sections.loaded[0]).toBe("stable:instructions");
    expect(before.sections.loaded.at(-1)).toBe("user-delta");

    const sel = await selectFirst(s, id, p);
    const after = (await s.call("GET", `/api/projects/${id}/context`)).json().context;
    expect(after.projectVersion).toBe(sel.version);
    expect(after.rawBytes).toBeGreaterThan(after.suppliedBytes);
    expect(after.retrieval).not.toBeNull();
    expect(after.retrieval.handle).toMatch(/^obs:sha256:[0-9a-f]{16}$/);
    expect(after.retrieval.digestMatches).toBe(true);
    expect(after.retrieval.retrievedBytes).toBe(after.retrieval.bytes);
    expect(after.skills.tags.map((t: { tag: string }) => t.tag)).not.toContain("compare");

    const file = join(s.dir, "projects", id, "project.json");
    const disk = JSON.parse(await readFile(file, "utf8")) as Project;
    disk.goal = { ...disk.goal!, targetId: "m-missing" } as Project["goal"];
    await writeFile(file, JSON.stringify(disk));
    const t = (await s.call("POST", `/api/projects/${id}/test`, { revision: sel.spec!.revision, events: runtimeEvents(sel, { emitAction: true }) })).json().project as Project;
    expect(t.checks.some((c) => c.status === "fail")).toBe(true);
    const failing = (await s.call("GET", `/api/projects/${id}/context`)).json().context;
    expect(failing.skills.tags.map((x: { tag: string }) => x.tag)).toContain("fix");
    expect(failing.skills.loaded.map((x: { id: string }) => x.id)).toContain("regression-repair");
  });

  it("shows measured provider tokens separately from the estimate when a model ran", async () => {
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: () => scripted([WIRE]) });
    const id = (await s.call("POST", "/api/projects", { raw: TOURNAMENT })).json().project.id;
    await s.call("POST", `/api/projects/${id}/interpret`, { raw: TOURNAMENT, mode: "auto" });
    await waitFor(() => s.store.get(id), (p) => p.state === "choices");
    const c = (await s.call("GET", `/api/projects/${id}/context`)).json().context;
    expect(c.measured.promptTokens).toBe(100);
    expect(c.measured.label).toMatch(/Counted by Ollama/);
  });
});

describe("preference ordering", () => {
  const roomy = { layout: 0.1, density: 0.2, motion: 0, type: 0.3, contrast: 0.8 };
  const tight = { layout: 0.9, density: 0.9, motion: 1, type: 0.8, contrast: 0.8 };
  const mid = { layout: 0.5, density: 0.5, motion: 0.5, type: 0.5, contrast: 0.8 };
  const items = [
    { id: "tight", features: tight },
    { id: "mid", features: mid },
    { id: "roomy", features: roomy },
  ];

  it("keeps the original order until two comparisons", () => {
    const one = updatePairwise(emptyModel(), roomy, tight);
    const r = suggestOrder(one, items, null);
    expect(r.learned).toBe(false);
    expect(r.order.map((o) => o.id)).toEqual(["tight", "mid", "roomy"]);
    expect(r.why).toMatch(/after 2 comparisons; you have made 1/);
  });

  it("after two comparisons orders by learned weights, in plain words, with no percentages", () => {
    let m = updatePairwise(emptyModel(), roomy, tight);
    m = updatePairwise(m, roomy, mid);
    const r = suggestOrder(m, items, null);
    expect(r.learned).toBe(true);
    expect(r.order.map((o) => o.id)).toEqual(["roomy", "mid", "tight"]);
    expect(r.why).toMatch(/roomier spacing|quieter layouts|less motion|smaller headings/);
    expect(r.why).not.toMatch(/\d+\s?%|confiden/i);
    expect(r.order[0]!.note).toBe("Closest to what you picked so far");
  });

  it("an explicit choice stays first even when the weights prefer another", () => {
    let m = updatePairwise(emptyModel(), roomy, tight);
    m = updatePairwise(m, roomy, mid);
    const r = suggestOrder(m, items, "tight");
    expect(r.order[0]).toEqual({ id: "tight", pinned: true, note: "Your pick" });
    expect(r.order.slice(1).map((o) => o.id)).toEqual(["roomy", "mid"]);
    expect(r.why).toMatch(/current pick stays first/);
  });

  it("the server's selection feeds the ordering of the next directions", async () => {
    const s = await makeApp();
    const { id, p } = await interpretManual(s);
    const picked = await selectFirst(s, id, p, 1);
    expect(picked.preference.updates).toBeGreaterThanOrEqual(2);
    const r = suggestOrder(picked.preference, picked.directions.map((d) => ({ id: d.direction.id, features: features(d.spec) })), picked.selectedId);
    expect(r.order[0]!.id).toBe(picked.selectedId);
    expect(r.learned).toBe(true);
  });
});

describe("recorded run", () => {
  const recorded = resolve(__dirname, "../examples/recorded-run");

  it("serves the committed recording read-only and checks its hashes", async () => {
    const s = await makeApp({ recordedDir: recorded });
    const r = (await s.call("GET", "/api/recorded-run")).json().recorded;
    expect(r.mode).toBe("manual");
    expect(r.unchanged).toBe(true);
    expect(r.spec.title).toBeTruthy();
    expect(r.files.map((f: { path: string }) => f.path)).toEqual(expect.arrayContaining(["index.html", "receipt.json", "checks.json", "site.json"]));
    expect(r.recordedMd).toMatch(/^# Recorded run/);
    expect(JSON.parse(await readFile(join(recorded, "receipt.json"), "utf8")).modelRequests).toBe(0);
  });

  it("notices a hand edit and reports a missing recording", async () => {
    const copy = await mkdtemp(join(tmpdir(), "intentos-recorded-"));
    await cp(recorded, copy, { recursive: true });
    await writeFile(join(copy, "README.md"), "hand edited");
    const s = await makeApp({ recordedDir: copy });
    const r = (await s.call("GET", "/api/recorded-run")).json().recorded;
    expect(r.unchanged).toBe(false);
    expect(r.files.find((f: { path: string }) => f.path === "README.md").matches).toBe(false);
    const none = await makeApp({ recordedDir: join(copy, "nope") });
    const miss = await none.call("GET", "/api/recorded-run");
    expect(miss.status).toBe(404);
    expect(miss.json().error).toMatch(/record-example/);
  });
});

