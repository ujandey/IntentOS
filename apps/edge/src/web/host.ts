import qrcode from "qrcode-generator";
import {
  SAMPLE_GOAL,
  SAMPLE_TOURNAMENT,
  applyPatch,
  parsePlaytestFile,
  readPath,
  type Goal,
  type LayoutAnchor,
  type PatchPath,
  type RuntimeMessage,
  type SiteSpec,
} from "@intentos/contracts";
import type { Analysis, AttemptView, Candidate, CreateRoomResponse, HostDelta, HostSnapshot, NoteView, PatchExport, ServerMessage } from "../shared/api.ts";
import { metrics, sampleLabel } from "../shared/evidence.ts";
import { BASE_PATH } from "../shared/limits.ts";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "../shared/taxonomy.ts";
import { api, ApiError, connectLive, countdown, fill, formatMs, h, mountSite, plural, randomId, svg, type Frame, type LiveStatus } from "./common.ts";
import "./styles.css";

const app = document.getElementById("app")!;
const STORE = "intentos.host";

type HostSession = CreateRoomResponse;

function loadSession(): HostSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as HostSession | null;
    return s && s.expiresAt > Date.now() ? s : null;
  } catch {
    return null;
  }
}

function saveSession(s: HostSession | null) {
  try {
    if (s) sessionStorage.setItem(STORE, JSON.stringify(s));
    else sessionStorage.removeItem(STORE);
  } catch {}
}

const existing = loadSession();
if (existing) startRoom(existing);
else showSetup();

function header(right: Node | null = null) {
  return h("header", { class: "top" }, h("div", { class: "brand" }, h("span", { class: "mark" }, "IntentOS"), h("span", { class: "product" }, "Playtest")), right);
}

function goalsFor(spec: SiteSpec): Goal[] {
  if (spec.content.kind === "tournament")
    return spec.content.fixtures.map((f) => ({ id: `save-${f.id}`.slice(0, 48), text: `Save the ${f.time ? `${f.time} ` : ""}${f.category} match.`.slice(0, 120), kind: "saved" as const, targetId: f.id }));
  if (spec.content.kind === "shop")
    return [
      ...spec.content.items.map((i) => ({ id: `shortlist-${i.id}`.slice(0, 48), text: `Add ${i.name} to your shortlist.`.slice(0, 120), kind: "shortlisted" as const, targetId: i.id })),
      ...spec.content.filters.map((f) => ({ id: `filter-${f.id}`.slice(0, 48), text: `Show only ${f.label.toLowerCase()}.`.slice(0, 120), kind: "filtered" as const, filterId: f.id })),
    ];
  return [{ id: "rsvp", text: "Say you will come.", kind: "rsvp" as const }];
}

function sharedSummary(spec: SiteSpec): string[] {
  const out = [`Page title: ${spec.title}`];
  if (spec.tagline) out.push(`Tagline: ${spec.tagline}`);
  if (spec.content.kind === "tournament") out.push(`${plural(spec.content.fixtures.length, "match", "matches")} with names, times and courts`, `Event name: ${spec.content.event.name}`);
  if (spec.content.kind === "shop") out.push(`${plural(spec.content.items.length, "item")} with names and prices`, `${plural(spec.content.filters.length, "filter")}`);
  if (spec.content.kind === "content") out.push(`${plural(spec.content.sections.length, "section")} of text`);
  out.push(`Design settings: ${spec.layout} layout, colours, type, motion ${spec.tokens.motion}`);
  if (spec.locked.length) out.push(`Locked settings that will never be changed: ${spec.locked.join(", ")}`);
  return out;
}

function showSetup() {
  let spec: SiteSpec = SAMPLE_TOURNAMENT;
  let goal: Goal = SAMPLE_GOAL;
  let source = "sample";
  const status = h("p", { class: "status", role: "status" });
  const preview = h("div", { class: "share-preview" });
  const code = h("input", { type: "password", autocomplete: "off", id: "operator-code", placeholder: "Access code", "aria-describedby": "code-help" });
  const goalSelect = h("select", { id: "goal-select" });
  const goalText = h("input", { type: "text", id: "goal-text", maxlength: 120 });
  const file = h("input", { type: "file", accept: "application/json,.json", id: "spec-file", class: "visually-hidden" });
  const sampleBtn = h("button", { class: "choice is-on", "aria-pressed": "true" }, h("strong", null, "Use the sample tournament"), h("span", null, "Campus Night Smash, 5 sample matches"));
  const uploadBtn = h("label", { class: "choice", for: "spec-file" }, h("strong", null, "Upload your site file"), h("span", null, "A reviewed SiteSpec JSON from IntentOS Studio"));
  const create = h("button", { class: "btn primary big" }, "Create test room");

  const refreshPreview = () => {
    const goals = goalsFor(spec);
    const key = (g: Goal) => `${g.kind}:${"targetId" in g ? g.targetId : "filterId" in g ? g.filterId : ""}`;
    fill(goalSelect, ...goals.map((g, i) => h("option", { value: String(i), selected: key(g) === key(goal) }, g.text)));
    goalText.value = goal.text;
    const payload = { spec, goal };
    fill(preview, 
      h("h3", null, "What testers' phones receive"),
      h("ul", { class: "facts" }, ...sharedSummary(spec).map((s) => h("li", null, s)), h("li", null, `Task: ${goal.text}`)),
      h("h3", null, "Never sent"),
      h("p", { class: "muted" }, "Your original request, project files, keys, hidden instructions, images and audio stay on your computer."),
      h("h3", null, "Where it goes and for how long"),
      h("p", { class: "muted" }, "One Cloudflare Durable Object holds this room. Tester comments are read by Cloudflare Workers AI. The room closes after 30 minutes and everything in it is deleted. You can close it sooner."),
      h("details", null, h("summary", null, "See the exact data"), h("pre", { class: "json" }, JSON.stringify(payload, null, 2))),
    );
  };
  goalSelect.addEventListener("change", () => {
    goal = goalsFor(spec)[Number(goalSelect.value)]!;
    refreshPreview();
  });
  goalText.addEventListener("input", () => {
    const t = goalText.value.trim().slice(0, 120);
    if (t) goal = { ...goal, text: t };
  });
  sampleBtn.addEventListener("click", () => {
    spec = SAMPLE_TOURNAMENT;
    goal = SAMPLE_GOAL;
    source = "sample";
    sampleBtn.classList.add("is-on");
    uploadBtn.classList.remove("is-on");
    status.textContent = "";
    refreshPreview();
  });
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    if (f.size > 64 * 1024) {
      status.textContent = "That file is larger than 64 KB, so it cannot be a single site file.";
      return;
    }
    try {
      const parsed = parsePlaytestFile(JSON.parse(await f.text()));
      if (!parsed.ok) {
        status.textContent = `This file is not a valid site file: ${parsed.issues.slice(0, 3).join("; ")}`;
        return;
      }
      spec = parsed.spec;
      goal = parsed.goal ?? goalsFor(spec)[0]!;
      source = f.name;
      uploadBtn.classList.add("is-on");
      sampleBtn.classList.remove("is-on");
      status.textContent = `Loaded ${f.name}.`;
      refreshPreview();
    } catch {
      status.textContent = "This file is not valid JSON.";
    }
  });
  create.addEventListener("click", async () => {
    if (!code.value) {
      status.textContent = "Enter the access code first.";
      code.focus();
      return;
    }
    create.disabled = true;
    status.textContent = "Creating the room...";
    try {
      const r = await api<CreateRoomResponse>("/api/rooms", { body: { operatorCode: code.value, spec, goal: source === "sample" && goal.id === SAMPLE_GOAL.id && goal.text === SAMPLE_GOAL.text ? SAMPLE_GOAL : goal } });
      saveSession(r);
      startRoom(r);
    } catch (e) {
      create.disabled = false;
      status.textContent = e instanceof ApiError ? e.message : "Could not create the room.";
    }
  });
  refreshPreview();
  fill(app, 
    header(),
    h(
      "main",
      { class: "setup" },
      h(
        "section",
        { class: "setup-main" },
        h("h1", null, "Can someone try this?"),
        h("p", { class: "lede" }, "Watch a real person try one task on your website, hear what confused them, and test a fix with them in a few minutes."),
        h("div", { class: "choices" }, sampleBtn, uploadBtn, file),
        h("div", { class: "field" }, h("label", { for: "goal-select" }, "Task for testers"), goalSelect),
        h("div", { class: "field" }, h("label", { for: "goal-text" }, "How the task is worded"), goalText, h("span", { class: "hint" }, "Describe the goal, not the steps. Do not reveal where to tap.")),
        h("div", { class: "field" }, h("label", { for: "operator-code" }, "Access code"), code, h("span", { class: "hint", id: "code-help" }, "Given by whoever set up this server. It stops strangers from opening rooms.")),
        create,
        status,
      ),
      h("aside", { class: "setup-side" }, preview),
    ),
  );
}

function qrSvg(text: string): SVGElement {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const m = 4;
  const root = svg("svg", { viewBox: `0 0 ${n + m * 2} ${n + m * 2}`, class: "qr", role: "img", "aria-label": "QR code for the join link", "shape-rendering": "crispEdges" });
  root.append(svg("rect", { x: 0, y: 0, width: n + m * 2, height: n + m * 2, fill: "#ffffff" }));
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  root.append(svg("path", { d, fill: "#191B1A" }));
  return root;
}

const OP_LABEL: Partial<Record<PatchPath, string>> = {
  "primaryAction.showLabel": "Show text label",
  "primaryAction.minTargetPx": "Control size (px)",
  "primaryAction.placement": "Control position",
  "primaryAction.icon": "Icon",
  "primaryAction.feedback": "Confirmation after tap",
  "tokens.contrast": "Contrast",
  "tokens.motion": "Motion",
  layout: "Layout",
};

function fmtValue(v: unknown): string {
  if (v === true) return "yes";
  if (v === false) return "no";
  return String(v);
}

function startRoom(session: HostSession) {
  let snap: HostSnapshot | null = null;
  let frame: Frame | null = null;
  let frameRev = -1;
  let anchors: LayoutAnchor[] = [];
  let layoutW = 360;
  let layoutH = 800;
  let liveStatus: LiveStatus = "polling";
  let busy = false;
  let lastSeq = 0;
  let errorText = "";
  const joinUrl = `${location.origin}${BASE_PATH}join#${session.roomId}.${session.inviteToken}`;

  const statusEl = h("div", { class: "room-status" });
  const closeBtn = h("button", { class: "btn quiet" }, "Close room and delete data");
  const inviteEl = h("section", { class: "panel invite" });
  const testersEl = h("section", { class: "panel" });
  const versionsEl = h("section", { class: "panel" });
  const frameBox = h("div", { class: "host-frame" });
  const overlay = svg("svg", { class: "paths", "aria-hidden": "true" });
  const stage = h("div", { class: "stage" }, frameBox, overlay);
  const stageCaption = h("p", { class: "caption" });
  const observedEl = h("section", { class: "panel" });
  const reportedEl = h("section", { class: "panel" });
  const analysisEl = h("section", { class: "panel analysis" });
  const resultsEl = h("section", { class: "panel" });
  const errorEl = h("p", { class: "error", role: "alert", hidden: true });

  fill(app, 
    header(h("div", { class: "top-right" }, statusEl, closeBtn)),
    errorEl,
    h(
      "main",
      { class: "room" },
      h("div", { class: "col left" }, inviteEl, testersEl, versionsEl),
      h("div", { class: "col center" }, h("div", { class: "stage-head" }, h("h2", null, "Live page"), stageCaption), h("div", { class: "stage-scroll" }, stage)),
      h("div", { class: "col right" }, observedEl, reportedEl, analysisEl, resultsEl),
    ),
  );

  closeBtn.addEventListener("click", async () => {
    if (!confirm("Close the room? Testers are disconnected and all events and comments are deleted.")) return;
    try {
      await api(`/api/rooms/${session.roomId}`, { method: "DELETE", token: session.hostToken });
    } catch {}
    ended("You closed the room. Its data was deleted.");
  });

  function showError(text: string) {
    errorText = text;
    errorEl.hidden = !text;
    errorEl.textContent = text;
  }

  function ended(reason: string) {
    live.stop();
    saveSession(null);
    frame?.destroy();
    fill(app, header(), h("main", { class: "setup" }, h("section", { class: "setup-main" }, h("h1", null, "Room closed"), h("p", { class: "lede" }, reason), h("button", { class: "btn primary", onclick: () => location.reload() }, "Start a new room"))));
  }

  function renderInvite() {
    const copy = h("button", { class: "btn" }, "Copy link");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(joinUrl);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Select the link and copy it";
      }
      window.setTimeout(() => (copy.textContent = "Copy link"), 2000);
    });
    const link = h("input", { class: "mono link", readonly: true, value: joinUrl, "aria-label": "Join link", onfocus: (e: Event) => (e.target as HTMLInputElement).select() });
    fill(inviteEl, 
      h("h2", null, "Invite a tester"),
      h("p", { class: "muted" }, "Scan with a phone camera. No app or login needed."),
      h("div", { class: "qr-box" }, qrSvg(joinUrl)),
      h("div", { class: "link-row" }, link, copy),
      h("p", { class: "hint" }, "This link only lets people try the page. It never gives access to this host view."),
    );
  }

  function latestAttempt(sessionId: string): AttemptView | undefined {
    return [...(snap?.attempts ?? [])].reverse().find((a) => a.session === sessionId);
  }

  function describeAttempt(a: AttemptView | undefined): string {
    if (!a) return "joined, not started";
    if (a.outcome === "success") return `finished on v${a.rev} in ${formatMs(a.durationMs)}`;
    if (a.outcome === "gave_up") return `gave up on v${a.rev}`;
    if (a.outcome === "abandoned") return `stopped on v${a.rev}`;
    return `trying v${a.rev}${a.misses ? `, ${plural(a.misses, "tap")} beside the control` : ""}`;
  }

  function renderTesters() {
    const s = snap!;
    fill(testersEl, 
      h("h2", null, "Testers ", h("span", { class: "mono count" }, `${s.sessions.filter((x) => !x.left).length}/${s.room.caps.sessions}`)),
      s.sessions.length
        ? h(
            "ul",
            { class: "testers" },
            ...s.sessions.map((x) =>
              h(
                "li",
                { class: x.left ? "left" : "" },
                h("span", { class: "who" }, x.label),
                h("span", { class: "what" }, x.left ? "left" : describeAttempt(latestAttempt(x.id))),
                x.arm ? h("span", { class: "tag" }, `group ${x.arm}`) : null,
              ),
            ),
          )
        : h("p", { class: "empty" }, "Waiting for the first tester"),
    );
  }

  async function mutate(path: string, body: Record<string, unknown>) {
    if (!snap || busy) return null;
    busy = true;
    showError("");
    renderAll();
    try {
      return await api<unknown>(path, { token: session.hostToken, body: { requestId: randomId(12), expectedRevision: snap.room.liveRev, ...body } });
    } catch (e) {
      showError(e instanceof ApiError ? e.message : "That did not work.");
      if (e instanceof ApiError && e.status === 409) live.resync();
      return null;
    } finally {
      busy = false;
      renderAll();
    }
  }

  async function exportPatch() {
    try {
      const data = await api<PatchExport>(`/api/rooms/${session.roomId}/export`, { token: session.hostToken });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = h("a", { href: URL.createObjectURL(blob), download: `${data.specId}-v${data.result.revision}-patch.json` });
      document.body.append(a);
      a.click();
      a.remove();
    } catch (e) {
      showError(e instanceof ApiError ? e.message : "Export failed.");
    }
  }

  function renderVersions() {
    const s = snap!;
    const live = s.revisions.find((r) => r.rev === s.room.liveRev)!;
    const ab = s.room.ab;
    const canUndo = live.kind !== "initial" && !ab?.active;
    fill(versionsEl, 
      h("h2", null, "Versions"),
      h(
        "ol",
        { class: "versions" },
        ...s.revisions.map((r) =>
          h(
            "li",
            { class: r.rev === s.room.liveRev ? "is-live" : "" },
            h("span", { class: "mono" }, `v${r.rev}`),
            h("span", null, r.kind === "initial" ? "As shared" : r.note),
            r.rev === s.room.liveRev ? h("span", { class: "tag live" }, "live") : null,
          ),
        ),
      ),
      h(
        "div",
        { class: "stack" },
        canUndo ? h("button", { class: "btn", disabled: busy, onclick: () => void mutate(`/api/rooms/${session.roomId}/revisions`, { action: "undo" }) }, live.kind === "undo" ? "Redo the change" : "Undo last change") : null,
        live.kind === "patch" && !ab?.active
          ? h("button", { class: "btn", disabled: busy, onclick: () => void mutate(`/api/rooms/${session.roomId}/revisions`, { action: "ab_start" }) }, `Compare v${live.parent} and v${live.rev} with new testers`)
          : null,
        ab?.active ? h("button", { class: "btn", disabled: busy, onclick: () => void mutate(`/api/rooms/${session.roomId}/revisions`, { action: "ab_stop" }) }, "Stop the comparison") : null,
        live.kind === "patch" ? h("button", { class: "btn quiet", onclick: () => void exportPatch() }, "Download approved change (JSON)") : null,
      ),
      ab?.active ? h("p", { class: "hint" }, `New testers are split at random between v${ab.aRev} and v${ab.bRev} and keep their version. People who already tried are counted separately.`) : null,
    );
  }

  function onRuntime(m: RuntimeMessage) {
    if (m.kind === "layout") {
      anchors = m.anchors;
      layoutW = m.viewportW;
      layoutH = m.scrollH;
      if (!frame!.iframe.dataset.sized) {
        frame!.iframe.dataset.sized = "1";
        frame!.iframe.style.height = `${Math.min(3000, Math.max(760, m.scrollH))}px`;
      }
      drawPaths();
    }
  }

  function renderStage() {
    const s = snap!;
    if (frameRev !== s.liveSpec.revision) {
      frame?.destroy();
      anchors = [];
      frame = mountSite(frameBox, s.liveSpec, s.room.goal, onRuntime, `Live page, version ${s.liveSpec.revision}`);
      frameRev = s.liveSpec.revision;
    }
    drawPaths();
  }

  function center(id: string) {
    const a = anchors.find((x) => x.componentId === id);
    return a ? { x: a.x + a.w / 2, y: a.y + a.h / 2 } : null;
  }

  function drawPaths() {
    if (!snap) return;
    const frameH = frame ? frame.iframe.getBoundingClientRect().height || 760 : 760;
    void layoutH;
    overlay.setAttribute("viewBox", `0 0 ${layoutW} ${frameH}`);
    overlay.setAttribute("width", String(layoutW));
    overlay.setAttribute("height", String(frameH));
    overlay.replaceChildren();
    const recent = snap.attempts.filter((a) => a.rev === frameRev && a.path.length).slice(-3);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let drawn = 0;
    recent.forEach((a, i) => {
      const pts = a.path.map((step) => {
        const [kind, id] = step.split(">") as [string, string];
        return { kind, p: center(id) };
      }).filter((x): x is { kind: string; p: { x: number; y: number } } => !!x.p);
      if (!pts.length) return;
      drawn++;
      const off = (i - 1) * 6;
      const d = pts.map((x, j) => `${j ? "L" : "M"}${x.p.x + off} ${x.p.y + off}`).join(" ");
      overlay.append(svg("path", { d, class: "trail" }));
      pts.forEach((x, j) => {
        overlay.append(svg("circle", { cx: x.p.x + off, cy: x.p.y + off, r: x.kind === "miss" ? 9 : 6, class: x.kind === "miss" ? "miss" : x.kind === "act" ? "act" : "tap" }));
        if (j === pts.length - 1 && a.outcome === "success") overlay.append(svg("circle", { cx: x.p.x + off, cy: x.p.y + off, r: 13, class: "done" }));
      });
      if (!reduce && pts.length > 1) {
        const dot = svg("circle", { r: 4, class: "runner" });
        const anim = svg("animateMotion", { dur: `${Math.max(1.5, pts.length * 0.7)}s`, repeatCount: "indefinite", path: d });
        dot.append(anim);
        overlay.append(dot);
      }
    });
    const s = snap;
    const shown = s.attempts.filter((a) => a.rev === frameRev).length;
    stageCaption.textContent = drawn
      ? `Showing the last ${plural(drawn, "attempt")} on v${frameRev}. Dots sit on the tapped control or row, not the exact finger position. Hollow rings are taps beside the control.`
      : shown
        ? `v${frameRev} is live. No taps to draw yet.`
        : `v${frameRev} is live. Waiting for the first tester.`;
  }

  function highlight(id: string | null) {
    frame?.send({ kind: "highlight", componentId: id });
  }

  function metricRow(label: string, value: string) {
    return h("div", { class: "metric" }, h("span", { class: "k" }, label), h("span", { class: "v mono" }, value));
  }

  function renderObserved() {
    const s = snap!;
    const live = s.attempts.filter((a) => a.rev === s.room.liveRev);
    const m = metrics(live);
    fill(observedEl, 
      h("h2", null, "Observed ", h("span", { class: "sub" }, `on v${s.room.liveRev}`)),
      m.attempts === 0
        ? h("p", { class: "empty" }, "Waiting for the first tester")
        : h(
            "div",
            { class: "metrics" },
            metricRow("Testers", String(m.sessions)),
            metricRow("Finished the task", `${m.successes} of ${m.attempts}`),
            metricRow("Gave up or stopped", `${m.gaveUp + m.abandoned} of ${m.attempts}`),
            metricRow("Taps beside the control", String(m.misses)),
            metricRow("Extra taps per attempt", m.extraClicksPerAttempt === null ? "none yet" : m.extraClicksPerAttempt.toFixed(2)),
            metricRow("Median time to finish, finishers only", formatMs(m.medianSuccessMs)),
          ),
      m.attempts ? h("p", { class: "hint" }, `${sampleLabel(m.sessions)}. Events are reported by testers' browsers; the server recomputes whether the goal was reached.`) : null,
    );
  }

  function classChip(n: NoteView) {
    const c = n.classification;
    if (!c) return h("span", { class: "chip" }, "not analysed");
    if (c.source === "manual") return h("span", { class: "chip manual" }, `${CATEGORY_LABEL[c.category!]} (manual)`);
    if (c.status === "abstain") return h("span", { class: "chip unsure" }, "AI not sure");
    if (c.status === "no_issue") return h("span", { class: "chip" }, "Not about using the page");
    return h("span", { class: "chip ai" }, `${CATEGORY_LABEL[c.category!]} (AI)`);
  }

  function manualPicker(n: NoteView, label = "Pick the issue yourself (manual)") {
    const sel = h("select", { "aria-label": label }, h("option", { value: "" }, label), ...CATEGORIES.map((c) => h("option", { value: c }, CATEGORY_LABEL[c])));
    sel.addEventListener("change", () => {
      if (sel.value) void runManual(n.id, sel.value as Category);
    });
    return sel;
  }

  async function runManual(noteId: number, category: Category) {
    await mutate(`/api/rooms/${session.roomId}/analyze`, { manual: { noteId, category } });
  }

  function why(n: NoteView) {
    const s = snap!;
    const c = n.classification;
    const att = s.attempts.filter((a) => a.session === n.session && a.rev === n.rev);
    const ev = att.length ? `${n.sessionLabel} on v${n.rev}: ${plural(att.length, "attempt")}, ${att.filter((a) => a.outcome === "success").length} finished, ${plural(att.reduce((x, a) => x + a.misses, 0), "tap")} beside the control.` : `${n.sessionLabel} has no recorded attempt on v${n.rev}.`;
    return h(
      "details",
      { class: "why" },
      h("summary", null, "Why this suggestion?"),
      h(
        "dl",
        null,
        h("dt", null, "Note"),
        h("dd", null, n.text),
        h("dt", null, "Pointed at"),
        h("dd", null, n.componentLabel, " ", h("span", { class: "mono muted" }, n.componentId)),
        h("dt", null, "What they did"),
        h("dd", null, ev),
        c?.best ? h("dt", null, "Closest example") : null,
        c?.best ? h("dd", null, `${CATEGORY_LABEL[c.best.category]}: "${c.best.example}" `, h("span", { class: "mono" }, `cosine ${c.best.score.toFixed(3)}`)) : null,
        c?.runnerUp ? h("dt", null, "Runner-up") : null,
        c?.runnerUp ? h("dd", null, `${CATEGORY_LABEL[c.runnerUp.category]}: "${c.runnerUp.example}" `, h("span", { class: "mono" }, `cosine ${c.runnerUp.score.toFixed(3)}`)) : null,
        c?.contrast ? h("dt", null, "Closest opposite example") : null,
        c?.contrast ? h("dd", null, `"${c.contrast.example}" `, h("span", { class: "mono" }, `cosine ${c.contrast.score.toFixed(3)}`)) : null,
        h("dt", null, "Source"),
        h(
          "dd",
          null,
          !c
            ? "Not analysed yet."
            : c.source === "manual"
              ? "Picked by the host (manual)."
              : c.provenance
                ? `${c.provenance.model}, ${c.provenance.mode === "fixture" ? "recorded vectors from an earlier real run (fixture mode)" : "live Workers AI call"}, taxonomy ${c.provenance.taxonomyVersion}, batch ${c.provenance.batchId}. Similarity is not probability.`
                : "Unknown.",
        ),
      ),
      manualPicker(n),
    );
  }

  function renderReported() {
    const s = snap!;
    const notes = s.notes.filter((n) => n.rev === s.room.liveRev);
    const older = s.notes.length - notes.length;
    const firsts = notes.filter((n) => !notes.some((m) => m.norm === n.norm && m.id < n.id));
    fill(reportedEl, 
      h("h2", null, "Reported ", h("span", { class: "sub" }, `${plural(notes.length, "note")} from ${plural(new Set(notes.map((n) => n.session)).size, "tester")}`)),
      firsts.length
        ? h(
            "ul",
            { class: "notes" },
            ...firsts.map((n) => {
              const same = notes.filter((m) => m.norm === n.norm);
              const people = new Set(same.map((m) => m.session)).size;
              return h(
                "li",
                { onmouseenter: () => highlight(n.componentId), onmouseleave: () => highlight(null), onfocusin: () => highlight(n.componentId) },
                h("p", { class: "note-text", lang: "" }, n.text),
                h("div", { class: "note-meta" }, h("span", null, n.sessionLabel), h("span", null, n.componentLabel), same.length > 1 ? h("span", { class: "mono" }, `same note ${same.length} times, ${plural(people, "person", "people")}`) : null, classChip(n)),
                why(n),
              );
            }),
          )
        : h("p", { class: "empty" }, notes.length ? "" : "No comments yet. Testers can tap 'This confused me'."),
      older ? h("p", { class: "hint" }, `${plural(older, "note")} on earlier versions are kept but not counted here.`) : null,
    );
  }

  function candidatePreview(c: Candidate) {
    const s = snap!;
    const before = h("div", { class: "ab-frame" });
    const after = h("div", { class: "ab-frame" });
    const box = h("div", { class: "ab" }, h("figure", null, h("figcaption", null, `Now (v${s.room.liveRev})`), before), h("figure", null, h("figcaption", null, "With this change"), after));
    const frames: Frame[] = [];
    void (async () => {
      if (!c.patch) return;
      const r = await applyPatch(s.liveSpec, c.patch);
      if (!r.ok) return;
      frames.push(mountSite(before, s.liveSpec, null, () => {}, "Current version"));
      frames.push(mountSite(after, r.spec, null, () => {}, "Proposed version"));
    })();
    return box;
  }

  function renderAnalysis() {
    const s = snap!;
    const a: Analysis | null = s.analysis && s.analysis.rev === s.room.liveRev ? s.analysis : null;
    const run = h("button", { class: "btn primary", disabled: busy }, busy ? "Working..." : a ? "Analyse again" : "Find the problem");
    run.addEventListener("click", () => void mutate(`/api/rooms/${session.roomId}/analyze`, {}));
    const parts: (Node | null)[] = [h("div", { class: "row between" }, h("h2", null, "Diagnosis"), run)];
    if (!a) {
      parts.push(h("p", { class: "muted" }, "When a few people have tried, ask Workers AI to group their comments and suggest the smallest fix. Nothing changes until you approve it."));
      fill(analysisEl, ...parts);
      return;
    }
    const ai = a.ai;
    parts.push(
      h(
        "p",
        { class: `ai-line ${ai.status}` },
        ai.message,
        " ",
        h(
          "span",
          { class: "mono muted" },
          [
            a.mode === "fixture" ? "fixture mode, recorded vectors" : "@cf/baai/bge-m3",
            `${plural(ai.callsMade, "call")}`,
            `${plural(ai.textsEmbedded, "distinct note")} sent`,
            ai.textsReused ? `${ai.textsReused} reused` : "",
            ai.duplicateNotes ? `${plural(ai.duplicateNotes, "duplicate")} not sent` : "",
            ai.callsAvoidedByDedupe ? `${plural(ai.callsAvoidedByDedupe, "call")} avoided` : "",
            ai.neurons !== null ? `${ai.neurons.toFixed(4)} neurons reported by Cloudflare` : "",
            `room allowance ${s.room.usage.aiCalls}/${s.room.caps.aiCalls}`,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      ),
    );
    parts.push(h("p", { class: "hypothesis" }, a.hypothesis));
    const reported = a.categories.filter((c) => !c.sources.includes("observed"));
    const observed = a.categories.filter((c) => c.sources.includes("observed"));
    const commenters = new Set(s.notes.filter((n) => n.rev === a.rev).map((n) => n.session)).size;
    if (reported.length)
      parts.push(
        h("h3", null, "What people said"),
        h(
          "ul",
          { class: "cats" },
          ...reported.map((c) =>
            h(
              "li",
              { class: c.category === a.primary ? "is-primary" : "" },
              h("span", null, CATEGORY_LABEL[c.category]),
              h("span", { class: "mono" }, `${c.sessions} of ${commenters} commenters`),
              h("span", { class: "muted" }, `${plural(c.notes, "note")}${c.duplicates ? `, ${c.duplicates} repeated` : ""}, ${c.sources.map((x) => (x === "ai" ? "AI" : "manual")).join(" + ")}`),
            ),
          ),
        ),
      );
    if (observed.length)
      parts.push(
        h("h3", null, "What people did"),
        h("ul", { class: "cats" }, ...observed.map((c) => h("li", null, h("span", null, "Tapped beside the save control"), h("span", { class: "mono" }, `${c.sessions} of ${a.observed.sessions} testers`), h("span", { class: "muted" }, "observed, not reported")))),
      );
    const unsure = s.notes.filter((n) => a.needsConfirmation.includes(n.id) && n.classification?.source !== "manual");
    if (unsure.length)
      parts.push(
        h("h3", null, "Please confirm"),
        ...unsure.map((n) => {
          const c = n.classification!;
          return h(
            "div",
            { class: "confirm" },
            h("p", null, "The AI is not sure what this note means: ", h("q", null, n.text)),
            h(
              "div",
              { class: "row wrap" },
              c.best ? h("button", { class: "btn small", onclick: () => void runManual(n.id, c.best!.category) }, CATEGORY_LABEL[c.best.category]) : null,
              c.runnerUp ? h("button", { class: "btn small", onclick: () => void runManual(n.id, c.runnerUp!.category) }, CATEGORY_LABEL[c.runnerUp.category]) : null,
              manualPicker(n, "Something else"),
            ),
          );
        }),
      );
    const chosen = a.candidates.find((c) => c.status === "chosen");
    if (chosen) {
      const sim = chosen.simulated;
      parts.push(
        h("h3", null, "Smallest change that fits the evidence"),
        h(
          "div",
          { class: "change" },
          h("p", { class: "change-title" }, chosen.title),
          h(
            "table",
            { class: "diff" },
            h("thead", null, h("tr", null, h("th", null, "Setting"), h("th", null, "Now"), h("th", null, "After"))),
            h("tbody", null, ...chosen.ops.map((op) => h("tr", null, h("td", null, OP_LABEL[op.path] ?? op.path), h("td", { class: "mono" }, fmtValue(readPath(s.liveSpec, op.path))), h("td", { class: "mono" }, fmtValue(op.value))))),
          ),
          sim
            ? h(
                "p",
                { class: "sim" },
                h("strong", null, "Simulated: mechanical compatibility only. "),
                `Replayed ${plural(sim.pathsReplayed, sim.pathSource === "recorded" ? "recorded path" : "expected path")} through the old and new page logic. Goal still reachable: ${sim.successPathStillWorks ? "yes" : "no"}. Other state unchanged: ${sim.unrelatedStateUnchanged ? "yes" : "no"}. Content unchanged: ${sim.contentUnchanged ? "yes" : "no"}. This does not show that people will understand it better; only a retest can.`,
                ...sim.notes.map((x) => ` ${x}`),
              )
            : null,
          candidatePreview(chosen),
          h("button", { class: "btn primary big", disabled: busy || !!s.room.ab?.active, onclick: () => void mutate(`/api/rooms/${session.roomId}/revisions`, { action: "approve", candidateId: chosen.id }) }, "Approve and send to testers"),
          s.room.ab?.active ? h("p", { class: "hint" }, "Stop the comparison before approving another change.") : null,
        ),
      );
    } else if (a.primary === null) parts.push(h("p", { class: "muted" }, "No change is suggested. Nothing on the page will be modified."));
    const rejected = a.candidates.filter((c) => c.status === "rejected");
    if (rejected.length)
      parts.push(
        h("details", { class: "rejected" }, h("summary", null, `Other changes considered (${rejected.length}${a.combosConsidered ? `, ${plural(a.combosConsidered, "two-change combination")}` : ""})`), h("ul", null, ...rejected.map((c) => h("li", null, h("strong", null, c.ops.length ? c.title : c.id.replace(/^p\d+-/, "")), " ", h("span", { class: "muted" }, c.reason))))),
      );
    fill(analysisEl, ...parts);
  }

  function metricsRows(label: string, list: AttemptView[]) {
    const m = metrics(list);
    return h(
      "tr",
      null,
      h("th", { scope: "row" }, label),
      h("td", { class: "mono" }, String(m.sessions)),
      h("td", { class: "mono" }, `${m.successes}/${m.attempts}`),
      h("td", { class: "mono" }, String(m.gaveUp + m.abandoned)),
      h("td", { class: "mono" }, m.extraClicksPerAttempt === null ? "-" : m.extraClicksPerAttempt.toFixed(2)),
      h("td", { class: "mono" }, formatMs(m.medianSuccessMs)),
    );
  }

  function table(rows: Node[]) {
    return h(
      "table",
      { class: "results" },
      h("thead", null, h("tr", null, h("th", null, ""), h("th", null, "Testers"), h("th", null, "Finished"), h("th", null, "Gave up"), h("th", null, "Extra taps"), h("th", null, "Median time*"))),
      h("tbody", null, ...rows),
    );
  }

  function renderResults() {
    const s = snap!;
    if (s.revisions.length < 2) {
      resultsEl.replaceChildren();
      resultsEl.hidden = true;
      return;
    }
    resultsEl.hidden = false;
    const rows: Node[] = [];
    for (const r of s.revisions) {
      const list = s.attempts.filter((a) => a.rev === r.rev && (a.outcome !== "open" || a.actions + a.misses > 0));
      if (!list.length && r.rev !== s.room.liveRev) continue;
      const repeatIds = new Set(s.attempts.filter((a) => a.rev < r.rev).map((a) => a.session));
      rows.push(metricsRows(`v${r.rev}${r.rev > 0 ? " retested" : ""}`, list));
      if (r.rev > 0) {
        const first = list.filter((a) => !repeatIds.has(a.session));
        const repeat = list.filter((a) => repeatIds.has(a.session));
        if (repeat.length) rows.push(metricsRows("  people trying again", repeat));
        if (first.length) rows.push(metricsRows("  first-time testers", first));
      }
    }
    const ab = s.room.ab;
    const abRows: Node[] = [];
    if (ab) {
      const fresh = s.sessions.filter((x) => x.joinedDuringAb);
      for (const arm of ["A", "B"] as const) {
        const ids = new Set(fresh.filter((x) => x.arm === arm).map((x) => x.id));
        abRows.push(metricsRows(`${arm}: v${arm === "A" ? ab.aRev : ab.bRev}`, s.attempts.filter((a) => ids.has(a.session))));
      }
    }
    const liveAttempts = s.attempts.filter((a) => a.rev === s.room.liveRev);
    fill(resultsEl, 
      h("h2", null, "Retested"),
      h("p", { class: "hint" }, "Only real people after each change count here. Simulated replays never do. People trying again may do better simply because they have seen the page before."),
      table(rows),
      ab ? h("h3", null, ab.active ? "Comparison running" : "Comparison") : null,
      ab ? table(abRows) : null,
      ab ? h("p", { class: "hint" }, `${sampleLabel(s.sessions.filter((x) => x.joinedDuringAb).length)}. New testers only, assigned at random. No claim about cause.`) : null,
      h("p", { class: "hint" }, `${sampleLabel(new Set(liveAttempts.map((a) => a.session)).size)}. *Median time runs from the page being ready to finishing, among people who finished.`),
    );
  }

  function renderStatus() {
    const s = snap;
    fill(statusEl, 
      h("span", { class: `dot ${liveStatus}` }),
      h("span", null, liveStatus === "live" ? "Live" : liveStatus === "polling" ? "Reconnecting" : "Offline"),
      s ? h("span", { class: "mono" }, `${countdown(s.room.expiresAt)} left`) : null,
      s ? h("span", { class: "muted" }, s.room.aiMode === "fixture" ? "AI: fixture mode" : "AI: Workers AI") : null,
    );
  }

  const sigs = new Map<HTMLElement, string>();
  function maybe(el: HTMLElement, sig: unknown, fn: () => void) {
    const key = JSON.stringify(sig);
    if (sigs.get(el) === key) return;
    sigs.set(el, key);
    fn();
  }

  function renderAll() {
    if (!snap) return;
    const s = snap;
    renderStatus();
    maybe(testersEl, [s.sessions, s.attempts.map((a) => [a.id, a.outcome, a.misses, a.durationMs])], renderTesters);
    maybe(versionsEl, [s.revisions, s.room.ab, s.room.liveRev, busy], renderVersions);
    renderStage();
    maybe(observedEl, [s.attempts, s.room.liveRev], renderObserved);
    maybe(reportedEl, [s.notes, s.room.liveRev, s.attempts.length], renderReported);
    maybe(analysisEl, [s.analysis?.id, s.room.liveRev, busy, s.room.ab?.active, s.notes.map((n) => n.classification?.source)], renderAnalysis);
    maybe(resultsEl, [s.attempts, s.revisions.length, s.sessions, s.room.ab], renderResults);
    if (errorText) errorEl.hidden = false;
  }

  function apply(d: HostDelta) {
    const s = snap!;
    const upsert = <T extends { id: string | number }>(list: T[], item: T) => {
      const i = list.findIndex((x) => x.id === item.id);
      if (i >= 0) list[i] = item;
      else list.push(item);
    };
    if (d.kind === "session") upsert(s.sessions, d.session);
    else if (d.kind === "attempt") upsert(s.attempts, d.attempt);
    else if (d.kind === "note") upsert(s.notes, d.note);
    else if (d.kind === "notes_removed") s.notes = s.notes.filter((n) => n.session !== d.session);
    else if (d.kind === "room") s.room = d.room;
    else if (d.kind === "revision") {
      const i = s.revisions.findIndex((r) => r.rev === d.revision.rev);
      if (i >= 0) s.revisions[i] = d.revision;
      else s.revisions.push(d.revision);
      s.liveSpec = d.liveSpec;
      s.room = d.room;
    } else if (d.kind === "analysis") s.analysis = d.analysis;
  }

  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderAll();
    });
  }

  function onLive(m: ServerMessage) {
    if (m.type === "snapshot" && m.snapshot.role === "host") {
      snap = m.snapshot;
      lastSeq = m.snapshot.seq;
      scheduleRender();
    } else if (m.type === "delta" && snap) {
      if (m.seq <= lastSeq) return;
      if (m.seq !== lastSeq + 1) {
        live.resync();
        return;
      }
      lastSeq = m.seq;
      apply(m.delta as HostDelta);
      scheduleRender();
    }
  }

  async function poll() {
    try {
      const s = await api<HostSnapshot>(`/api/rooms/${session.roomId}/state`, { token: session.hostToken });
      onLive({ type: "snapshot", snapshot: s });
    } catch (e) {
      if (e instanceof ApiError && [403, 404, 410].includes(e.status)) ended(e.status === 410 ? "The room expired after 30 minutes and its data was deleted." : "This room is no longer available.");
    }
  }

  const live = connectLive({
    roomId: session.roomId,
    token: session.hostToken,
    onMessage: onLive,
    poll,
    onStatus: (st) => {
      liveStatus = st;
      renderStatus();
    },
    onClosed: (reason) => ended(`${reason} Its data was deleted.`),
  });
  renderInvite();
  void poll();
  window.setInterval(renderStatus, 1000);
}
