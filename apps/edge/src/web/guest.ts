import { viewportClass, type RuntimeMessage, type TaskEvent } from "@intentos/contracts";
import type { EventsResponse, GuestSnapshot, JoinResponse, ServerMessage } from "../shared/api.ts";
import { LIMITS } from "../shared/limits.ts";
import { api, ApiError, connectLive, countdown, h, mountSite, randomId, type Frame } from "./common.ts";
import "./styles.css";

const app = document.getElementById("app")!;
const STORE = "intentos.guest";

interface Saved {
  roomId: string;
  sessionToken: string;
  sessionId: string;
  expiresAt: number;
}

function readInvite(): { roomId: string; invite: string } | null {
  const frag = location.hash.slice(1);
  const dot = frag.indexOf(".");
  if (dot < 1) return null;
  const roomId = frag.slice(0, dot);
  const invite = frag.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{22}$/.test(roomId) || !/^[A-Za-z0-9_-]{32,64}$/.test(invite)) return null;
  return { roomId, invite };
}

function loadSaved(roomId: string | null): Saved | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) ?? "null") as Saved | null;
    if (!s || s.expiresAt < Date.now() || (roomId && s.roomId !== roomId)) return null;
    return s;
  } catch {
    return null;
  }
}

function save(s: Saved | null) {
  try {
    if (s) sessionStorage.setItem(STORE, JSON.stringify(s));
    else sessionStorage.removeItem(STORE);
  } catch {}
}

function screen(...children: (Node | null)[]) {
  app.replaceChildren(h("main", { class: "guest-screen" }, ...children));
}

function message(title: string, body: string) {
  screen(h("section", { class: "guest-card" }, h("h1", null, title), h("p", null, body)));
}

const invite = readInvite();
if (invite) history.replaceState(null, "", location.pathname);
const saved = loadSaved(invite?.roomId ?? null);

if (saved) startTask(saved);
else if (invite) showConsent(invite);
else message("This link is not complete", "Ask the person running the test for a fresh link or QR code.");

function showConsent(inv: { roomId: string; invite: string }) {
  const status = h("p", { class: "status", role: "status" });
  const start = h("button", { class: "btn primary big" }, "Start");
  start.addEventListener("click", async () => {
    start.disabled = true;
    status.textContent = "Joining...";
    try {
      const r = await api<JoinResponse>("/api/join", { body: { roomId: inv.roomId, invite: inv.invite, consent: true, width: window.innerWidth } });
      const s = { roomId: inv.roomId, sessionToken: r.sessionToken, sessionId: r.sessionId, expiresAt: r.expiresAt };
      save(s);
      startTask(s);
    } catch (e) {
      start.disabled = false;
      status.textContent = e instanceof ApiError ? e.message : "Could not join.";
    }
  });
  screen(
    h(
      "section",
      { class: "guest-card" },
      h("p", { class: "eyebrow" }, "Website test"),
      h("h1", null, "Someone wants to know if their website is easy to use."),
      h("p", null, "You will get one small task. Try it the way you normally would. There are no wrong answers. It takes about a minute."),
      h(
        "ul",
        { class: "facts" },
        h("li", null, "Your taps on the test page are recorded anonymously. No name, account, camera or screen recording."),
        h("li", null, "If you choose to leave a comment, it goes to the person running the test. Other testers never see it."),
        h("li", null, "Taps and comments are processed by Cloudflare. Everything is deleted when the room closes, within 30 minutes."),
      ),
      start,
      h("button", { class: "btn quiet", onclick: () => message("No problem", "Nothing was recorded. You can close this page.") }, "No thanks"),
      status,
    ),
  );
}

function startTask(s: Saved) {
  let snap: GuestSnapshot | null = null;
  let frame: Frame | null = null;
  let epoch = randomId(9);
  let loadedAt = performance.now();
  let localSeq = 0;
  let queue: TaskEvent[] = [];
  let inflight: { requestId: string; events: TaskEvent[]; rev: number } | null = null;
  let flushTimer = 0;
  let done = false;
  let pointed: { componentId: string; label: string } | null = null;
  let live: ReturnType<typeof connectLive> | null = null;
  let collapsed = false;

  const frameBox = h("div", { class: "guest-frame" });
  const goalText = h("span", { class: "goal-text" });
  const goalToggle = h("button", { class: "goal-toggle", "aria-expanded": "true" }, "Hide");
  const goalBar = h("div", { class: "goal-bar" }, h("span", { class: "goal-label" }, "Your task"), goalText, goalToggle);
  const notice = h("div", { class: "notice", role: "status", hidden: true });
  const sheet = h("div", { class: "sheet", hidden: true });
  const pointBanner = h("div", { class: "point-banner", hidden: true }, h("span", null, "Tap the part of the page that confused you."), h("button", { class: "btn small", onclick: () => setPoint(false) }, "Cancel"));
  const confusedBtn = h("button", { class: "btn primary", onclick: () => setPoint(true) }, "This confused me");
  const giveUpBtn = h("button", { class: "btn", onclick: () => giveUp() }, "I can't do it");
  const leaveBtn = h("button", { class: "btn quiet", onclick: () => void leave() }, "Leave");
  const timer = h("span", { class: "mono timer", title: "Time left in this room" });
  goalToggle.addEventListener("click", () => {
    collapsed = !collapsed;
    goalBar.classList.toggle("collapsed", collapsed);
    goalToggle.textContent = collapsed ? "Show task" : "Hide";
    goalToggle.setAttribute("aria-expanded", String(!collapsed));
  });
  app.replaceChildren(
    h("div", { class: "guest-app" }, goalBar, pointBanner, notice, frameBox, h("nav", { class: "guest-actions" }, confusedBtn, giveUpBtn, h("span", { class: "spacer" }), timer, leaveBtn), sheet),
  );
  const tick = () => (timer.textContent = countdown(s.expiresAt));
  tick();
  window.setInterval(tick, 1000);

  function showNotice(text: string | null, action?: { label: string; run: () => void }) {
    notice.hidden = !text;
    notice.replaceChildren(...(text ? [h("span", null, text), action ? h("button", { class: "btn small", onclick: action.run }, action.label) : ""] : []));
  }

  function setPoint(on: boolean) {
    if (!frame) return;
    if (on && snap && snap.notesLeft <= 0) {
      showNotice("You have sent as many comments as this test allows. Thank you.");
      return;
    }
    frame.send({ kind: "point_mode", enabled: on });
    pointBanner.hidden = !on;
    confusedBtn.hidden = on;
  }

  function elapsed() {
    return Math.min(3_600_000, Math.max(0, Math.round(performance.now() - loadedAt)));
  }

  function enqueue(ev: TaskEvent) {
    queue.push(ev);
    window.clearTimeout(flushTimer);
    flushTimer = window.setTimeout(() => void flush(), ev.type === "feedback" || ev.type === "goal_reached" ? 0 : 350);
  }

  async function flush(attempt = 0): Promise<void> {
    if (!snap) return;
    if (!inflight) {
      if (!queue.length) return;
      inflight = { requestId: randomId(12), events: queue.slice(0, LIMITS.maxEventsPerRequest), rev: snap.spec.revision };
      queue = queue.slice(inflight.events.length);
    } else if (attempt === 0) return;
    try {
      const r = await api<EventsResponse>(`/api/rooms/${s.roomId}/events`, { token: s.sessionToken, body: { requestId: inflight.requestId, expectedRevision: inflight.rev, epoch, events: inflight.events } });
      const hadNote = inflight.events.some((e) => e.type === "feedback");
      inflight = null;
      if (hadNote) noteResult(r.noteStatus);
      if (queue.length) void flush();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        inflight = null;
        queue = [];
        await refresh();
        return;
      }
      if (e instanceof ApiError && [403, 404, 410].includes(e.status)) return closed(e.message);
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) {
        inflight = null;
        return;
      }
      window.setTimeout(() => void flush(attempt + 1), Math.min(10_000, 800 * 2 ** attempt));
    }
  }

  function noteResult(st: EventsResponse["noteStatus"]) {
    if (st === "stored") {
      if (snap) snap.notesLeft = Math.max(0, snap.notesLeft - 1);
      showNotice("Thanks. Your note was sent.");
    } else if (st === "throttled") showNotice("Please wait a few seconds before sending another note.");
    else if (st === "limit") showNotice("This test cannot take more comments. Thank you.");
  }

  function onRuntime(m: RuntimeMessage) {
    if (!snap) return;
    if (m.kind === "event") {
      if (m.event.revision !== snap.spec.revision) return;
      enqueue(m.event);
      if (m.event.type === "goal_reached" && !done) {
        done = true;
        showNotice("Done. You finished the task.", { label: "Try again", run: () => restart() });
      }
    } else if (m.kind === "pointed") {
      pointBanner.hidden = true;
      confusedBtn.hidden = false;
      pointed = { componentId: m.componentId, label: m.label };
      openSheet();
    }
  }

  function openSheet() {
    if (!pointed || !snap) return;
    const ta = h("textarea", { maxlength: LIMITS.noteMaxChars, rows: 3, placeholder: "For example: I could not see a save button", "aria-label": "What was confusing?" });
    const count = h("span", { class: "mono hint" }, `0/${LIMITS.noteMaxChars}`);
    ta.addEventListener("input", () => (count.textContent = `${ta.value.length}/${LIMITS.noteMaxChars}`));
    const sendBtn = h("button", { class: "btn primary" }, "Send note");
    sendBtn.addEventListener("click", () => {
      const text = ta.value.trim();
      if (!text || !snap || !pointed) {
        ta.focus();
        return;
      }
      enqueue({ seq: localSeq++, t: elapsed(), revision: snap.spec.revision, viewport: viewportClass(window.innerWidth), type: "feedback", componentId: pointed.componentId, note: text.slice(0, LIMITS.noteMaxChars) });
      closeSheet();
    });
    sheet.replaceChildren(
      h(
        "div",
        { class: "sheet-body", role: "dialog", "aria-label": "Describe what confused you" },
        h("p", { class: "eyebrow" }, "You pointed at"),
        h("p", { class: "pointed" }, pointed.label || "this part of the page"),
        h("label", { class: "field" }, h("span", null, "What was confusing? Any language is fine. You can also use your keyboard's microphone."), ta),
        h("div", { class: "row" }, count, h("span", { class: "hint" }, "Only the person running the test sees this. Please leave out personal details.")),
        h("div", { class: "row end" }, h("button", { class: "btn quiet", onclick: () => closeSheet() }, "Skip comment"), sendBtn),
      ),
    );
    sheet.hidden = false;
    ta.focus();
  }

  function closeSheet() {
    sheet.hidden = true;
    sheet.replaceChildren();
    pointed = null;
  }

  function giveUp() {
    if (!snap || done) return;
    enqueue({ seq: localSeq++, t: elapsed(), revision: snap.spec.revision, viewport: viewportClass(window.innerWidth), type: "give_up" });
    done = true;
    showNotice("Thanks, that helps too. Tap 'This confused me' to show what got in the way.", { label: "Try again", run: () => restart() });
  }

  function restart() {
    frame?.send({ kind: "reset" });
    done = false;
    showNotice(null);
  }

  function render(next: GuestSnapshot) {
    const changed = !snap || snap.spec.revision !== next.spec.revision;
    const hadPrevious = !!snap;
    snap = next;
    goalText.textContent = next.goal.text;
    s.expiresAt = next.expiresAt;
    if (!changed) return;
    frame?.destroy();
    epoch = randomId(9);
    loadedAt = performance.now();
    localSeq = 0;
    done = false;
    closeSheet();
    pointBanner.hidden = true;
    confusedBtn.hidden = false;
    frame = mountSite(frameBox, next.spec, next.goal, onRuntime, "Website to try");
    showNotice(hadPrevious ? "The page was just updated. Please try the task again." : null);
  }

  async function refresh() {
    try {
      render(await api<GuestSnapshot>(`/api/rooms/${s.roomId}/state`, { token: s.sessionToken }));
    } catch (e) {
      if (e instanceof ApiError && [403, 404, 410].includes(e.status)) closed(e.status === 403 ? "This session has ended." : e.message);
      else throw e;
    }
  }

  function onLive(m: ServerMessage) {
    if (m.type === "snapshot" && m.snapshot.role === "guest") render(m.snapshot);
    else if (m.type === "delta") void refresh().catch(() => {});
  }

  function closed(reason: string) {
    live?.stop();
    save(null);
    frame?.destroy();
    message("This test has ended", `${reason} Thank you for helping.`);
  }

  async function leave() {
    try {
      await api(`/api/rooms/${s.roomId}/leave`, { token: s.sessionToken, body: {} });
    } catch {}
    live?.stop();
    save(null);
    frame?.destroy();
    message("Thanks for helping", "Your comments were deleted. Anonymous tap counts stay until the room closes, then they are deleted too.");
  }

  live = connectLive({ roomId: s.roomId, token: s.sessionToken, onMessage: onLive, poll: refresh, onStatus: () => {}, onClosed: closed });
  void refresh().catch(() => showNotice("Connecting..."));
}
