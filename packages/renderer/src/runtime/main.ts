import {
  componentId,
  filterIds,
  goalMet,
  HOST_MESSAGE,
  INITIAL_STATE,
  MAX_LAYOUT_ANCHORS,
  reduce,
  RUNTIME_CONFIG_ID,
  RUNTIME_MESSAGE,
  targetIds,
  viewportClass,
  visibleItemIds,
  type Action,
  type ActionType,
  type LayoutAnchor,
  type RuntimeMessage,
  type SiteState,
  type TaskEvent,
} from "@intentos/contracts";
import type { RuntimeConfig } from "./config";

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;
type EventBody = DistributiveOmit<TaskEvent, "seq" | "t" | "revision" | "viewport">;

const cfgEl = document.getElementById(RUNTIME_CONFIG_ID);
const cfg = JSON.parse(cfgEl?.textContent ?? "null") as RuntimeConfig | null;
if (cfg && cfg.v === 1) boot(cfg);

function boot(cfg: RuntimeConfig): void {
  const { spec, goal } = cfg;
  const nonce = cfg.mode !== "export" && typeof cfg.nonce === "string" && cfg.nonce.length > 0 ? cfg.nonce : null;
  const root = document.documentElement;
  const feedback = spec.primaryAction.feedback;
  const motionOk = () => spec.tokens.motion !== "none" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let state: SiteState = INITIAL_STATE;
  let seq = 0;
  let startedAt: number | null = null;
  let goalSent = false;
  let pointing = false;
  let storageOk = cfg.mode === "export";

  const names = new Map<string, string>();
  if (spec.content.kind === "tournament") for (const f of spec.content.fixtures) names.set(f.id, `${f.a} vs ${f.b}`);
  if (spec.content.kind === "shop") for (const i of spec.content.items) names.set(i.id, i.name);
  if (spec.content.kind === "content") for (const s of spec.content.sections) names.set(s.id, s.heading);

  function post(msg: DistributiveOmit<RuntimeMessage, "source" | "nonce">): void {
    if (!nonce || window.parent === window) return;
    window.parent.postMessage({ source: RUNTIME_MESSAGE, nonce, ...msg }, "*");
  }

  function emit(body: EventBody): void {
    if (!nonce || seq > 10_000) return;
    const t = startedAt === null ? 0 : Math.min(3_600_000, Math.max(0, Math.round(performance.now() - startedAt)));
    const event = { ...body, seq: seq++, t, revision: spec.revision, viewport: viewportClass(window.innerWidth) } as TaskEvent;
    post({ kind: "event", event });
  }

  function ensureStarted(): void {
    if (startedAt !== null) return;
    startedAt = performance.now();
    emit({ type: "task_start" });
  }

  function load(): void {
    if (cfg.mode !== "export") return;
    try {
      const raw = window.localStorage.getItem(cfg.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { state?: Partial<SiteState> };
      const s = parsed.state ?? {};
      const targets = targetIds(spec);
      const filters = filterIds(spec);
      const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && targets.includes(x)) : []);
      state = {
        saved: ids(s.saved),
        shortlist: ids(s.shortlist),
        activeFilter: typeof s.activeFilter === "string" && filters.includes(s.activeFilter) ? s.activeFilter : null,
        rsvp: s.rsvp === true,
      };
    } catch {
      storageOk = false;
    }
  }

  function persist(): void {
    if (cfg.mode !== "export" || !storageOk) return;
    try {
      window.localStorage.setItem(cfg.storageKey, JSON.stringify({ v: 1, revision: spec.revision, state }));
    } catch {
      storageOk = false;
      paintStorageNote();
    }
  }

  function paintStorageNote(): void {
    for (const el of document.querySelectorAll<HTMLElement>("[data-storage-note]")) el.hidden = cfg.mode !== "export" || storageOk;
  }

  function isOn(target: string): boolean {
    if (spec.domain === "tournament") return state.saved.includes(target);
    if (spec.domain === "shop") return state.shortlist.includes(target);
    return state.rsvp;
  }

  function paint(): void {
    for (const btn of document.querySelectorAll<HTMLElement>("[data-act='primary']")) {
      const id = btn.dataset.target ?? "";
      const on = isOn(id);
      btn.setAttribute("aria-pressed", String(on));
      btn.closest("[data-row]")?.classList.toggle("is-on", on);
    }
    const visible = new Set(visibleItemIds(spec, state));
    if (spec.domain === "shop") {
      for (const el of document.querySelectorAll<HTMLElement>("[data-item]")) el.hidden = !visible.has(el.dataset.item ?? "");
      for (const el of document.querySelectorAll<HTMLElement>("[data-act='filter']")) el.setAttribute("aria-pressed", String((el.dataset.filter || null) === state.activeFilter));
      const total = spec.content.kind === "shop" ? spec.content.items.length : 0;
      for (const el of document.querySelectorAll<HTMLElement>("[data-results]")) el.textContent = `Showing ${visible.size} of ${total} items`;
      for (const el of document.querySelectorAll<HTMLElement>("[data-empty]")) el.hidden = visible.size > 0;
      for (const list of document.querySelectorAll<HTMLElement>("[data-shortlist-list]")) {
        list.replaceChildren(
          ...state.shortlist.map((id) => {
            const li = document.createElement("li");
            li.textContent = names.get(id) ?? id;
            return li;
          }),
        );
      }
      for (const el of document.querySelectorAll<HTMLElement>("[data-shortlist-empty]")) el.hidden = state.shortlist.length > 0;
    }
    const count = spec.domain === "tournament" ? state.saved.length : spec.domain === "shop" ? state.shortlist.length : state.rsvp ? 1 : 0;
    for (const el of document.querySelectorAll<HTMLElement>("[data-count]")) el.textContent = String(count);
    for (const el of document.querySelectorAll<HTMLElement>("[data-rsvp-done]")) el.hidden = !state.rsvp;
    root.classList.toggle("has-filter", state.activeFilter !== null);
  }

  let toastTimer = 0;
  function confirm(target: string, message: string, btn: HTMLElement): void {
    const live = document.getElementById("io-live");
    if (feedback === "none") return;
    if (live) live.textContent = message;
    if (feedback === "inline") {
      for (const n of document.querySelectorAll<HTMLElement>("[data-note]")) n.textContent = n.dataset.note === target ? message : "";
    }
    if (feedback === "toast") {
      const toast = document.getElementById("io-toast");
      if (toast) {
        toast.textContent = message;
        toast.classList.add("is-shown");
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => toast.classList.remove("is-shown"), 2600);
      }
    }
    if (motionOk()) {
      btn.classList.remove("is-pop");
      void btn.offsetWidth;
      btn.classList.add("is-pop");
    }
  }

  function apply(action: Action): boolean {
    const r = reduce(spec, state, action);
    if (!r.ok) return false;
    state = r.state;
    persist();
    paint();
    return true;
  }

  function checkGoal(): void {
    if (!goal || goalSent || !goalMet(goal, state)) return;
    goalSent = true;
    emit({ type: "goal_reached" });
  }

  function onPrimary(btn: HTMLElement): void {
    const target = btn.dataset.target ?? "";
    const cid = btn.dataset.cid ?? componentId("action", spec.primaryAction.id, target);
    ensureStarted();
    emit({ type: "target_selected", componentId: cid, outcome: "hit" });
    const on = isOn(target);
    const type: ActionType = spec.domain === "tournament" ? (on ? "unsave" : "save") : spec.domain === "shop" ? (on ? "shortlist_remove" : "shortlist_add") : "rsvp";
    if (!apply({ type, targetId: target })) return;
    emit({ type: "action", componentId: cid, action: type, targetId: target });
    const name = names.get(target) ?? "";
    const message =
      type === "save" ? `Saved: ${name}` : type === "unsave" ? `Removed from saved: ${name}` : type === "shortlist_add" ? `Added to shortlist: ${name}` : type === "shortlist_remove" ? `Removed from shortlist: ${name}` : "Response recorded";
    confirm(target, message, btn);
    checkGoal();
    scheduleLayout();
  }

  function onFilter(btn: HTMLElement): void {
    const id = btn.dataset.filter || null;
    ensureStarted();
    const action: Action = id ? { type: "filter_set", targetId: id } : { type: "filter_clear", targetId: null };
    if (!apply(action)) return;
    emit({ type: "action", componentId: btn.dataset.cid ?? componentId("filter", id ?? "all"), action: action.type, targetId: action.targetId });
    checkGoal();
    scheduleLayout();
  }

  function labelOf(el: HTMLElement): string {
    const text = (el.getAttribute("aria-label") || el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    return text.length > 80 ? `${text.slice(0, 79)}…` : text;
  }

  function setPointing(on: boolean): void {
    pointing = on;
    root.classList.toggle("is-pointing", on);
    const banner = document.getElementById("io-point");
    if (banner) banner.hidden = !on;
  }

  document.addEventListener(
    "click",
    (e) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el) return;
      if (pointing) {
        const hit = el.closest<HTMLElement>("[data-cid]");
        e.preventDefault();
        e.stopPropagation();
        if (!hit) return;
        post({ kind: "pointed", componentId: hit.dataset.cid!, label: labelOf(hit) });
        setPointing(false);
        return;
      }
      const act = el.closest<HTMLElement>("[data-act]");
      if (act) {
        if (act.dataset.act === "primary") onPrimary(act);
        else if (act.dataset.act === "filter") onFilter(act);
        return;
      }
      const row = el.closest<HTMLElement>("[data-row]");
      if (row && e.detail > 0) {
        ensureStarted();
        emit({ type: "target_selected", componentId: componentId("row", row.dataset.row ?? ""), outcome: "miss" });
      }
    },
    true,
  );

  let highlighted: HTMLElement | null = null;
  function highlight(id: string | null): void {
    highlighted?.classList.remove("is-highlighted");
    highlighted = null;
    if (!id) return;
    for (const el of document.querySelectorAll<HTMLElement>("[data-cid]")) {
      if (el.dataset.cid === id) {
        highlighted = el;
        break;
      }
    }
    if (!highlighted) return;
    highlighted.classList.add("is-highlighted");
    highlighted.scrollIntoView({ block: "nearest", behavior: motionOk() ? "smooth" : "auto" });
  }

  function rank(cid: string): number {
    if (cid.startsWith("action:")) return 0;
    if (cid.startsWith("row:") || cid.startsWith("card:")) return 1;
    return 2;
  }

  function sendLayout(): void {
    if (!nonce) return;
    const seen = new Set<string>();
    const all: LayoutAnchor[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("[data-cid]")) {
      const cid = el.dataset.cid!;
      if (seen.has(cid)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      seen.add(cid);
      all.push({ componentId: cid, x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) });
    }
    const anchors = all
      .map((a, i) => ({ a, i }))
      .sort((p, q) => rank(p.a.componentId) - rank(q.a.componentId) || p.i - q.i)
      .slice(0, MAX_LAYOUT_ANCHORS)
      .map((p) => p.a);
    post({ kind: "layout", anchors, viewportW: window.innerWidth, scrollH: document.documentElement.scrollHeight });
  }

  let layoutTimer = 0;
  function scheduleLayout(): void {
    if (!nonce) return;
    window.clearTimeout(layoutTimer);
    layoutTimer = window.setTimeout(sendLayout, 150);
  }

  window.addEventListener("message", (e: MessageEvent) => {
    if (!nonce || e.source !== window.parent || window.parent === window) return;
    const d = e.data as { source?: unknown; nonce?: unknown; command?: { kind?: unknown; enabled?: unknown; componentId?: unknown } } | null;
    if (!d || typeof d !== "object" || d.source !== HOST_MESSAGE || d.nonce !== nonce || !d.command || typeof d.command !== "object") return;
    const c = d.command;
    if (c.kind === "point_mode" && typeof c.enabled === "boolean") setPointing(c.enabled);
    else if (c.kind === "reset") {
      state = INITIAL_STATE;
      startedAt = null;
      goalSent = false;
      setPointing(false);
      highlight(null);
      for (const n of document.querySelectorAll<HTMLElement>("[data-note]")) n.textContent = "";
      paint();
      scheduleLayout();
      if (cfg.mode === "playtest") ensureStarted();
    } else if (c.kind === "highlight" && (c.componentId === null || (typeof c.componentId === "string" && c.componentId.length <= 96))) highlight(c.componentId as string | null);
  });

  load();
  paint();
  paintStorageNote();
  root.classList.add("io-ready");
  post({ kind: "ready", revision: spec.revision });
  if (cfg.mode === "playtest") ensureStarted();
  sendLayout();
  window.addEventListener("resize", scheduleLayout);
  void document.fonts?.ready.then(scheduleLayout);
}
