import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { CONTROLS } from "../src/shared/controls";
import { FAKE_QWEN, makeApp, scripted, waitFor, HOST, ORIGIN } from "./helpers";
import type { Project } from "../src/shared/project";

const TOURNAMENT = "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple.";

async function createAndInterpret(s: Awaited<ReturnType<typeof makeApp>>, raw: string, mode: "auto" | "manual" = "manual") {
  const created = await s.call("POST", "/api/projects", { raw });
  const id = created.json().project.id as string;
  const r = await s.call("POST", `/api/projects/${id}/interpret`, { raw, mode });
  expect(r.status).toBe(202);
  const p = await waitFor(() => s.store.get(id), (p) => p.state !== "interpreting" && p.state !== "draft");
  return { id, p };
}

async function select(s: Awaited<ReturnType<typeof makeApp>>, id: string, p: Project, i = 0) {
  const r = await s.call("POST", `/api/projects/${id}/select`, { directionId: p.directions[i]!.direction.id });
  expect(r.status).toBe(200);
  return r.json().project as Project;
}

describe("security middleware", () => {
  it("rejects unexpected hosts and origins, needs the session cookie for mutations and exports", async () => {
    const s = await makeApp();
    expect((await s.call("GET", "/api/status", undefined, { host: "evil.example:5310" })).status).toBe(421);
    expect((await s.call("GET", "/api/status", undefined, { origin: "http://evil.example" })).status).toBe(403);
    expect((await s.call("POST", "/api/projects", { raw: "" }, { cookie: "" })).status).toBe(401);
    expect((await s.call("POST", "/api/projects", { raw: "" }, { cookie: "intentos_session=wrong" })).status).toBe(401);
    const noOrigin = await s.app.inject({ method: "POST", url: "/api/projects", payload: { raw: "" }, headers: { host: HOST, cookie: `intentos_session=${s.token}` } });
    expect(noOrigin.statusCode).toBe(403);
    const ok = await s.call("POST", "/api/projects", { raw: "" });
    expect(ok.status).toBe(201);
    expect(ok.res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(String(ok.res.headers["content-security-policy"])).toContain("script-src 'self' 'sha256-");
    expect(String(ok.res.headers["content-security-policy"])).not.toMatch(/script-src[^;]*unsafe-inline/);
    const id = ok.json().project.id;
    expect((await s.call("GET", `/api/projects/${id}/export.zip`, undefined, { cookie: "" })).status).toBe(401);
    expect((await s.call("GET", "/api/projects/../../etc/passwd")).status).toBe(404);
    expect((await s.call("GET", "/api/projects/not-a-uuid")).status).toBe(404);
  });
  it("sets a SameSite=Strict HttpOnly cookie on the page and enforces size limits", async () => {
    const s = await makeApp();
    const page = await s.app.inject({ method: "GET", url: "/", headers: { host: HOST } });
    expect(String(page.headers["set-cookie"])).toMatch(/SameSite=Strict/);
    expect(String(page.headers["set-cookie"])).toMatch(/HttpOnly/);
    const big = await s.call("POST", "/api/projects", { raw: "x".repeat(30_000) });
    expect(big.status).toBe(413);
  });
  it("replays idempotent requests instead of repeating them", async () => {
    const s = await makeApp();
    const a = await s.call("POST", "/api/projects", { raw: "a" }, { "idempotency-key": "k1" });
    const b = await s.call("POST", "/api/projects", { raw: "a" }, { "idempotency-key": "k1" });
    expect(b.json().project.id).toBe(a.json().project.id);
    expect(b.res.headers["idempotent-replay"]).toBe("true");
    expect((await s.call("GET", "/api/projects")).json().projects).toHaveLength(1);
  });
});

describe("creation and zero-model editing", () => {
  it("runs the tournament flow, 20 slider changes with zero model calls, spacing-only undo and reload equality", async () => {
    const counter = { n: 0 };
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: (onReq) => { const c = scripted([JSON.stringify({ language: "en", deliverable: "website", siteKind: "tournament", title: "Campus Badminton Tournament", audience: "Students", goal: "Follow the fixtures", mustHave: ["Show fixtures"], avoid: ["purple"], style: ["night"], interactions: ["save"], questions: [], assumptions: [] })], counter); return { chat: (r) => (onReq(), c.chat(r)) }; } });
    const { id, p } = await createAndInterpret(s, TOURNAMENT, "auto");
    expect(p.state).toBe("choices");
    expect(p.brief!.origin).toBe("qwen");
    expect(p.ledger.modelRequests).toBe(1);
    expect(p.directions).toHaveLength(3);
    let cur = await select(s, id, p, 2);
    expect(["ready", "needs-review"]).toContain(cur.state);
    expect(cur.assets.some((a) => a.artifact.mediaType === "image/svg+xml")).toBe(true);
    const callsBefore = counter.n;
    const ranges = CONTROLS.filter((c) => c.kind === "range");
    for (let i = 0; i < 20; i++) {
      const c = ranges[i % ranges.length]!;
      if (c.kind !== "range") continue;
      const value = Math.round((c.min + ((i * 7) % 10) / 10 * (c.max - c.min)) / c.step) * c.step;
      const r = await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: cur.version, ops: [{ path: c.path, value: Number(value.toFixed(2)) }], label: c.label, source: "control" });
      expect(r.status, JSON.stringify(r.json())).toBe(200);
      cur = r.json().project;
    }
    expect(counter.n).toBe(callsBefore);
    expect(cur.ledger.modelRequests).toBe(1);

    const density0 = cur.spec!.tokens.density;
    cur = (await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: cur.version, ops: [{ path: "tokens.density", value: density0 === 0.9 ? 0.2 : 0.9 }], label: "Spacing", source: "control" })).json().project;
    cur = (await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: cur.version, ops: [{ path: "title", value: "Night Smash 2026" }], label: "Title", source: "content" })).json().project;
    const fixed = await s.call("POST", `/api/projects/${id}/correct`, { text: "you ruined the spacing, undo just that" });
    expect(fixed.json().resolution.kind).toBe("apply");
    cur = fixed.json().project;
    expect(cur.spec!.tokens.density).toBe(density0);
    expect(cur.spec!.title).toBe("Night Smash 2026");
    expect(counter.n).toBe(callsBefore);

    const stale = await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: cur.version - 1, ops: [{ path: "tokens.radiusPx", value: 4 }], label: "x", source: "control" });
    expect(stale.status).toBe(409);
    const purple = await s.call("PATCH", `/api/projects/${id}/spec`, { baseVersion: cur.version, ops: [{ path: "tokens.palette.accent", value: "#8a2be2" }], label: "x", source: "control" });
    expect(purple.status).toBe(422);
    expect(purple.json().error).toMatch(/purple/);

    const undo = await s.call("POST", `/api/projects/${id}/undo`, {});
    expect(undo.json().project.spec.tokens.density).not.toBe(density0);
    const redo = await s.call("POST", `/api/projects/${id}/redo`, {});
    expect(redo.json().project.spec.tokens.density).toBe(density0);
    cur = redo.json().project;

    await s.app.close();
    const again = await makeApp({}, s.dir);
    const reloaded = (await again.call("GET", `/api/projects/${id}`)).json().project;
    expect(reloaded).toEqual(cur);
  });

  it("mixes the layout of one direction with the type of another, undoably, and updates preferences", async () => {
    const s = await makeApp();
    const { id, p } = await createAndInterpret(s, TOURNAMENT);
    const [a, b, c] = p.directions;
    const r = await s.call("POST", `/api/projects/${id}/mix`, { layoutFrom: a!.direction.id, typeFrom: b!.direction.id, paletteFrom: c!.direction.id });
    expect(r.status).toBe(200);
    const mixed = r.json().project as Project;
    expect(mixed.spec!.layout).toBe(a!.spec.layout);
    expect(mixed.spec!.tokens.typePair).toBe(b!.spec.tokens.typePair);
    expect(mixed.spec!.tokens.palette).toEqual(c!.spec.tokens.palette);
    expect(mixed.preference.updates).toBeGreaterThan(0);
    const u = (await s.call("POST", `/api/projects/${id}/undo`, {})).json().project as Project;
    expect(u.spec!.tokens.typePair).toBe(a!.spec.tokens.typePair);
  });

  it("builds Mira Tea as a shop and an unseen domain as content, and labels a video as plan only", async () => {
    const s = await makeApp();
    const tea = await createAndInterpret(s, "Make a website for Mira Tea, filter under ₹100");
    expect(tea.p.brief!.domain).toBe("shop");
    expect(JSON.stringify(tea.p.directions).toLowerCase()).not.toMatch(/badminton|fixture/);
    const pottery = await createAndInterpret(s, "make a site for the Riverbend Pottery Club open studio with schedule, what to bring and directions, people should rsvp");
    expect(pottery.p.brief!.domain).toBe("content");
    expect(pottery.p.directions.map((d) => d.spec.layout)).toEqual(["editorial", "stack", "split"]);
    const video = await createAndInterpret(s, "make a 30 second video reel for my band");
    const v = await waitFor(() => s.store.get(video.id), (p) => p.state === "ready");
    expect(v.plan?.label).toBe("Plan and files only");
    expect(v.directions).toHaveLength(0);
    const z = await s.call("GET", `/api/projects/${video.id}/export.zip`);
    const pf = unzipSync(new Uint8Array(z.res.rawPayload));
    expect(Object.keys(pf)).toContain("PLAN.md");
    expect(Object.keys(pf)).not.toContain("index.html");
    expect(Object.keys(pf).some((n) => n.endsWith(".wav"))).toBe(false);
  });

  it("ignores a late model answer after the text was edited, and cancel keeps inputs", async () => {
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: () => scripted(["hang"]) });
    const created = (await s.call("POST", "/api/projects", { raw: "x" })).json().project;
    const run = (await s.call("POST", `/api/projects/${created.id}/interpret`, { raw: "badminton fixtures" })).json();
    await new Promise((r) => setTimeout(r, 50));
    await s.call("PUT", `/api/projects/${created.id}/raw`, { raw: "Make a website for Mira Tea" });
    await s.call("POST", `/api/runs/${run.runId}/cancel`, {});
    const p = await waitFor(() => s.store.get(created.id), (p) => p.state !== "interpreting");
    expect(p.raw).toBe("Make a website for Mira Tea");
    expect(p.brief).toBeNull();
    expect(s.bus.history(created.id).some((e) => e.outcome === "stale" || e.outcome === "cancelled")).toBe(true);
  });

  it("falls back to manual on deadline and never counts manual as Qwen", async () => {
    const s = await makeApp({ probe: async () => FAKE_QWEN, chatClient: (on) => { const c = scripted(["hang"]); return { chat: (r) => (on(), c.chat(r)) }; }, interpretDeadlineMs: 50 });
    const { p } = await createAndInterpret(s, TOURNAMENT, "auto");
    expect(p.brief!.origin).toBe("manual");
    expect(p.briefNotes.join(" ")).toMatch(/did not answer/);
    expect(p.ledger.modelRequests).toBe(1);
  });

  it("records a test only when the reducer agrees with the runtime events", async () => {
    const s = await makeApp();
    const { id, p } = await createAndInterpret(s, TOURNAMENT);
    const sel = await select(s, id, p);
    const ev = (seq: number, e: object) => ({ seq, t: seq * 100, revision: sel.spec!.revision, viewport: "wide", ...e });
    const fake = await s.call("POST", `/api/projects/${id}/test`, { revision: sel.spec!.revision, events: [ev(0, { type: "task_start" }), ev(1, { type: "goal_reached" })] });
    expect(fake.json().project.lastTest.passed).toBe(false);
    const real = await s.call("POST", `/api/projects/${id}/test`, { revision: sel.spec!.revision, events: [ev(0, { type: "task_start" }), ev(1, { type: "action", componentId: "action:save-match:m4", action: "save", targetId: "m4" }), ev(2, { type: "goal_reached" })] });
    expect(real.json().project.lastTest.passed).toBe(true);
  });
});

describe("export", () => {
  it("packs the section 7 file list with a working offline index.html and honest receipt", async () => {
    const s = await makeApp();
    const { id, p } = await createAndInterpret(s, TOURNAMENT);
    await select(s, id, p);
    const res = await s.call("GET", `/api/projects/${id}/export.zip`);
    expect(res.status).toBe(200);
    expect(res.res.headers["content-type"]).toBe("application/zip");
    const files = unzipSync(new Uint8Array(res.res.rawPayload));
    const names = Object.keys(files);
    for (const f of ["index.html", "DESIGN.md", "tokens.json", "BRIEF.json", "AGENTS.md", "TASKS.md", "BAN.md", "checks.json", "README.md", "assets/manifest.json", "NOTICES.md", "receipt.json", "NEXT_TASK.md", "site.json"]) expect(names).toContain(f);
    expect(names.some((n) => n.endsWith(".svg"))).toBe(true);
    expect(names.some((n) => n.endsWith(".wav"))).toBe(true);
    const html = strFromU8(files["index.html"]!);
    expect(html).not.toMatch(/(src|href)=["']https?:/);
    expect(html).toContain("<svg");
    const agents = strFromU8(files["AGENTS.md"]!);
    expect(agents.split(/\s+/).filter(Boolean).length).toBeLessThan(500);
    const ban = strFromU8(files["BAN.md"]!);
    expect(ban).toContain("## No purple");
    for (const k of ["reason:", "scope:", "source:", "severity:", "verification:", "exception:"]) expect(ban).toContain(k);
    const checks = JSON.parse(strFromU8(files["checks.json"]!)).checks as { id: string; status: string; detail: string; source: string }[];
    const lint = checks.find((c) => c.id === "design-lint")!;
    const slop = checks.find((c) => c.id === "slop-detector")!;
    console.log("design-lint:", lint.status, lint.source, lint.detail);
    console.log("slop-detector:", slop.status, slop.source, slop.detail);
    expect(["pass", "fail", "unchecked"]).toContain(lint.status);
    expect(["pass", "fail", "unchecked"]).toContain(slop.status);
    const receipt = JSON.parse(strFromU8(files["receipt.json"]!));
    const court = receipt.ran.find((r: { what: string }) => r.what === "court");
    expect(court.how).toMatch(/court-svg\.mcp/);
    expect(receipt.leftDevice).toEqual(["Nothing"]);
    expect(receipt.cost.apiFeesInr).toBe(0);
    expect(receipt.modelRequests).toBe(0);
    const brief = JSON.parse(strFromU8(files["BRIEF.json"]!));
    expect(brief.raw).toBe(TOURNAMENT.replace(/\s+/g, " ").trim());
    const manifest = JSON.parse(strFromU8(files["assets/manifest.json"]!));
    expect(manifest.every((m: { sha256: string }) => /^[0-9a-f]{64}$/.test(m.sha256))).toBe(true);
    expect(JSON.stringify(files).includes(s.token)).toBe(false);
    for (const f of Object.values(files)) expect(strFromU8(f, true).includes(s.token)).toBe(false);

    const san = unzipSync(new Uint8Array((await s.call("GET", `/api/projects/${id}/export.zip?sanitized=1`)).res.rawPayload));
    const sb = JSON.parse(strFromU8(san["BRIEF.json"]!));
    expect(sb.raw).toBe("");
    expect(strFromU8(san["receipt.json"]!)).not.toContain("prompt_eval_count");

    const pub = (await s.call("GET", `/api/projects/${id}/public-spec`)).json();
    const text = JSON.stringify(pub.file);
    expect(text).not.toContain("bro make");
    expect(pub.file.spec.locked).toEqual([]);
    expect(pub.file.goal.kind).toBe("saved");
    const next = (await s.call("GET", `/api/projects/${id}/next-task`)).json().prompt;
    expect(next).toContain("AGENTS.md");
  });
});

void ORIGIN;

