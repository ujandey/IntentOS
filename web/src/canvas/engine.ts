/**
 * The infinite canvas engine. Plain DOM, no React state: the camera lives here and is written to
 * the world element's transform inside one requestAnimationFrame loop, so panning and zooming
 * never re-render the app.
 */

export interface CanvasInsets {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export interface FrameOptions {
  /** "width" fits the nodes across and pins tall content to the top; "contain" fits both ways. Default "width". */
  fit?: "width" | "contain";
  /** Never zoom in past this while framing. Default 1. */
  maxZoom?: number;
  /** Jump instead of gliding. The very first frame is always instant. */
  instant?: boolean;
}

export interface Camera {
  x: number;
  y: number;
  z: number;
}

export const MIN_ZOOM = 0.3;
export const MAX_ZOOM = 2;
const GRID = 28;
const GRID_BLEED = 64;

interface NodeRec {
  id: string;
  el: HTMLElement;
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  placed: boolean;
}

type Gesture =
  | { type: "pan"; id: number; x: number; y: number; samples: { x: number; y: number; t: number }[]; lockY: boolean }
  | { type: "node"; id: number; x: number; y: number; rec: NodeRec }
  | { type: "maybe"; id: number; x: number; y: number; target: Element }
  | { type: "pinch"; dist: number; mx: number; my: number; cam: Camera };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mod = (v: number, n: number) => ((v % n) + n) % n;

function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
}

/** True when an element between `from` and `stop` can still scroll natively in the wheel's direction. */
function canScrollNatively(from: Element, stop: Element, dx: number, dy: number): boolean {
  for (let el: Element | null = from; el && el !== stop; el = el.parentElement) {
    const sh = el.scrollHeight - el.clientHeight;
    const sw = el.scrollWidth - el.clientWidth;
    if (sh <= 1 && sw <= 1) continue;
    const cs = getComputedStyle(el);
    const yOk = /auto|scroll/.test(cs.overflowY) || el.tagName === "TEXTAREA";
    const xOk = /auto|scroll/.test(cs.overflowX);
    if (yOk && sh > 1 && Math.abs(dy) >= Math.abs(dx) && ((dy < 0 && el.scrollTop > 0) || (dy > 0 && el.scrollTop < sh - 1))) return true;
    if (xOk && sw > 1 && Math.abs(dx) > Math.abs(dy) && ((dx < 0 && el.scrollLeft > 0) || (dx > 0 && el.scrollLeft < sw - 1))) return true;
  }
  return false;
}

export class CanvasEngine {
  gap = 56;
  compactBelow = 720;
  insets: Required<CanvasInsets> = { top: 0, right: 0, bottom: 0, left: 0 };

  private nodes = new Map<string, NodeRec>();
  private offsets = new Map<string, { dx: number; dy: number }>();
  private cam: Camera = { x: 0, y: 0, z: 1 };
  private target: Camera = { x: 0, y: 0, z: 1 };
  private stiffness = 18;
  private vel = { x: 0, y: 0 };
  private coasting = false;
  private raf = 0;
  private lastT = 0;
  private layoutRaf = 0;
  private dirty = true;
  private settleTimer = 0;

  private viewport: HTMLElement | null = null;
  private world: HTMLElement | null = null;
  private grid: HTMLElement | null = null;
  private zoomLabel: HTMLElement | null = null;
  private vw = 0;
  private vh = 0;
  private vx = 0;
  private vy = 0;
  private compact = false;
  private reduce = false;
  private gridSize = 0;
  private shownPct = -1;
  private zTop = 1;

  private gesture: Gesture | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private space = false;
  private lastPointerAt = 0;
  private suppressClickUntil = 0;

  private lastFrame: { ids?: string[]; opts: FrameOptions } | null = null;
  private framedAt = 0;
  private userMoved = false;
  private hasFramed = false;

  private ro: ResizeObserver | null = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.scheduleLayout());
  private cleanup: (() => void)[] = [];

  /* ---------------------------------------------------------------- nodes */

  register(id: string, el: HTMLElement, col: number, row: number) {
    const prev = this.nodes.get(id);
    if (prev && prev.el !== el) this.ro?.unobserve(prev.el);
    this.nodes.set(id, { id, el, col, row, x: 0, y: 0, w: 0, h: 0, placed: false });
    this.ro?.observe(el);
    this.dirty = true;
    this.scheduleLayout();
  }

  unregister(id: string, el: HTMLElement) {
    const rec = this.nodes.get(id);
    if (!rec || rec.el !== el) return;
    this.ro?.unobserve(el);
    this.nodes.delete(id);
    this.dirty = true;
    this.scheduleLayout();
  }

  private scheduleLayout() {
    this.dirty = true;
    if (this.layoutRaf || !this.viewport) return;
    this.layoutRaf = requestAnimationFrame(() => {
      this.layoutRaf = 0;
      this.layout();
      // Content that settles just after a frame request (fonts, late children) should not leave the camera off.
      if (this.lastFrame && !this.userMoved && performance.now() - this.framedAt < 1500) this.applyFrame(this.lastFrame.ids, this.lastFrame.opts, false);
    });
  }

  /** Auto layout: columns left to right, rows stacked by measured height. One column on phones. */
  layout() {
    const viewport = this.viewport;
    if (!viewport) return;
    this.dirty = false;
    const compact = this.vw < this.compactBelow;
    if (compact !== this.compact) {
      this.compact = compact;
      viewport.classList.toggle("is-compact", compact);
    }
    if (compact) viewport.style.setProperty("--canvas-compact-w", `${Math.max(240, this.vw - 24)}px`);

    const recs = [...this.nodes.values()].sort((a, b) => a.col - b.col || a.row - b.row);
    for (const r of recs) {
      r.w = r.el.offsetWidth;
      r.h = r.el.offsetHeight;
    }
    const gap = compact ? 20 : this.gap;
    let colX = 0;
    let y = 0;
    let colW = 0;
    let col: number | null = null;
    for (const r of recs) {
      if (!compact && col !== null && r.col !== col) {
        colX += colW + gap;
        colW = 0;
        y = 0;
      }
      col = r.col;
      const off = this.offsets.get(r.id);
      const nx = colX + (off?.dx ?? 0);
      const ny = y + (off?.dy ?? 0);
      y += r.h + gap;
      colW = Math.max(colW, r.w);
      if (r.placed && nx === r.x && ny === r.y) continue;
      r.x = nx;
      r.y = ny;
      r.el.style.transform = `translate3d(${nx}px, ${ny}px, 0)`;
      if (!r.placed) {
        r.placed = true;
        const el = r.el;
        // Positions ease on later reflows, never on the first placement.
        requestAnimationFrame(() => el.classList.add("is-placed"));
      }
    }
  }

  /** The floating chrome changed size: keep the last framing clear of it, unless the user has taken the camera. */
  insetsChanged() {
    if (this.lastFrame && !this.userMoved) this.applyFrame(this.lastFrame.ids, { ...this.lastFrame.opts, instant: performance.now() - this.framedAt < 600 }, false);
  }

  layoutIfDirty() {
    if (this.dirty) this.layout();
  }

  /* --------------------------------------------------------------- camera */

  getCamera(): Camera {
    return { ...this.cam };
  }

  /** Frame the named nodes (or all of them). */
  frame(ids?: string[], opts: FrameOptions = {}) {
    this.lastFrame = { ids, opts };
    this.framedAt = performance.now();
    this.userMoved = false;
    this.applyFrame(ids, opts, true);
  }

  private applyFrame(ids: string[] | undefined, opts: FrameOptions, relayout: boolean) {
    if (!this.viewport) return;
    if (relayout) this.layout();
    const recs = (ids ? ids.map((id) => this.nodes.get(id)) : [...this.nodes.values()]).filter((r): r is NodeRec => !!r && r.w > 0);
    if (!recs.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of recs) {
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y);
      x1 = Math.max(x1, r.x + r.w);
      y1 = Math.max(y1, r.y + r.h);
    }
    const pad = this.compact ? 12 : 36;
    const { top, right, bottom, left } = this.insets;
    const availW = Math.max(120, this.vw - left - right - pad * 2);
    const availH = Math.max(120, this.vh - top - bottom - pad * 2);
    const bw = x1 - x0;
    const bh = y1 - y0;
    const fit = opts.fit ?? "width";
    let z = Math.min(opts.maxZoom ?? 1, availW / bw);
    if (fit === "contain") z = Math.min(z, availH / bh);
    z = clamp(z, MIN_ZOOM, MAX_ZOOM);
    const x = left + pad + (availW - bw * z) / 2 - x0 * z;
    const fitsTall = bh * z <= availH;
    const y = fitsTall ? top + pad + (availH - bh * z) / 2 - y0 * z : top + pad - y0 * z;
    this.moveTo({ x: Math.round(x), y: Math.round(y), z }, opts.instant || !this.hasFramed ? 0 : 6.5);
    this.hasFramed = true;
  }

  /** Glide the camera. `stiffness` 0 jumps. */
  private moveTo(next: Camera, stiffness: number) {
    this.coasting = false;
    this.target = next;
    if (stiffness <= 0 || this.reduce) {
      this.cam = { ...next };
      if (this.hasFramed) this.viewport?.classList.add("is-moving");
      this.apply();
      this.settle();
      return;
    }
    this.stiffness = stiffness;
    this.start();
  }

  private focalPoint() {
    const { top, right, bottom, left } = this.insets;
    return { x: left + (this.vw - left - right) / 2, y: top + (this.vh - top - bottom) / 2 };
  }

  /** Zoom to an absolute level, holding the point under (cx, cy) still. */
  zoomTo(z: number, cx?: number, cy?: number, stiffness = 14) {
    const f = this.focalPoint();
    const px = cx ?? f.x;
    const py = cy ?? f.y;
    const nz = clamp(z, MIN_ZOOM, MAX_ZOOM);
    const t = this.target;
    const wx = (px - t.x) / t.z;
    const wy = (py - t.y) / t.z;
    this.userMoved = true;
    this.moveTo({ x: px - wx * nz, y: py - wy * nz, z: nz }, stiffness);
  }

  zoomBy(factor: number, cx?: number, cy?: number, stiffness?: number) {
    this.zoomTo(this.target.z * factor, cx, cy, stiffness);
  }

  panBy(dx: number, dy: number, stiffness = 16) {
    this.userMoved = true;
    this.moveTo({ x: this.target.x + dx, y: this.target.y + dy, z: this.target.z }, stiffness);
  }

  private start() {
    if (this.raf) return;
    window.clearTimeout(this.settleTimer);
    this.viewport?.classList.add("is-moving");
    this.lastT = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (t: number) => {
    this.raf = 0;
    const dt = this.lastT ? Math.min(0.05, (t - this.lastT) / 1000) : 1 / 60;
    this.lastT = t;
    const { cam, target } = this;
    let more = false;
    if (this.gesture && this.gesture.type !== "maybe") {
      // The pointer handlers already moved the camera 1:1; this frame only paints it.
      more = false;
    } else if (this.coasting) {
      cam.x += this.vel.x * dt;
      cam.y += this.vel.y * dt;
      const decay = Math.exp(-dt * 4.2);
      this.vel.x *= decay;
      this.vel.y *= decay;
      this.target = { ...cam };
      more = Math.hypot(this.vel.x, this.vel.y) > 12;
      if (!more) this.coasting = false;
    } else {
      const a = 1 - Math.exp(-dt * this.stiffness);
      cam.x += (target.x - cam.x) * a;
      cam.y += (target.y - cam.y) * a;
      cam.z += (target.z - cam.z) * a;
      more = Math.abs(target.x - cam.x) > 0.25 || Math.abs(target.y - cam.y) > 0.25 || Math.abs(target.z - cam.z) > 0.0006;
      if (!more) this.cam = { ...target };
    }
    this.apply();
    if (more) this.raf = requestAnimationFrame(this.tick);
    else if (!this.gesture || this.gesture.type === "maybe") this.settle();
  };

  /** At rest: snap to whole pixels and drop the compositor hint so text re-rasters crisp at the new zoom. */
  private settle() {
    window.clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      if (this.raf || (this.gesture && this.gesture.type !== "maybe")) return;
      this.cam.x = Math.round(this.cam.x);
      this.cam.y = Math.round(this.cam.y);
      this.target = { ...this.cam };
      this.apply();
      this.viewport?.classList.remove("is-moving");
    }, 180);
  }

  private apply() {
    const { world, grid } = this;
    if (!world) return;
    const { x, y, z } = this.cam;
    world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${z})`;
    // Parallax: the fixed backdrop drifts a few percent of the camera move and breathes with zoom, so frames read as floating above it.
    const root = document.documentElement.style;
    const clamp = (v: number) => Math.max(-56, Math.min(56, v));
    root.setProperty("--par-x", `${clamp(x * 0.045).toFixed(1)}px`);
    root.setProperty("--par-y", `${clamp(y * 0.045).toFixed(1)}px`);
    root.setProperty("--par-z", (1 + Math.max(-0.04, Math.min(0.06, (z - 1) * 0.06))).toFixed(4));
    if (grid) {
      let s = GRID * z;
      while (s < 20) s *= 2;
      if (Math.abs(s - this.gridSize) > 0.01) {
        this.gridSize = s;
        grid.style.setProperty("--grid", `${s}px`);
      }
      grid.style.transform = `translate3d(${mod(x + GRID_BLEED, s)}px, ${mod(y + GRID_BLEED, s)}px, 0)`;
    }
    const pct = Math.round(this.target.z * 100);
    if (pct !== this.shownPct && this.zoomLabel) {
      this.shownPct = pct;
      this.zoomLabel.textContent = `${pct}%`;
    }
  }

  /* ----------------------------------------------------------- attachment */

  attach(viewport: HTMLElement, world: HTMLElement, grid: HTMLElement | null, zoomLabel: HTMLElement | null) {
    this.viewport = viewport;
    this.world = world;
    this.grid = grid;
    this.zoomLabel = zoomLabel;
    this.gridSize = 0;
    this.shownPct = -1;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.reduce = mq.matches;
    const onMq = () => (this.reduce = mq.matches);
    mq.addEventListener("change", onMq);

    const measure = () => {
      const r = viewport.getBoundingClientRect();
      this.vw = r.width;
      this.vh = r.height;
      this.vx = r.left;
      this.vy = r.top;
    };
    const onResize = () => {
      measure();
      this.layout();
      if (this.lastFrame && !this.userMoved) this.applyFrame(this.lastFrame.ids, { ...this.lastFrame.opts, instant: true }, false);
    };
    measure();
    window.addEventListener("resize", onResize);

    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    on(viewport, "pointerdown", this.onPointerDown);
    on(viewport, "pointermove", this.onPointerMove);
    on(viewport, "pointerup", this.onPointerUp);
    on(viewport, "pointercancel", this.onPointerUp);
    on(viewport, "wheel", this.onWheel, { passive: false });
    // A pinch that starts over the floating chrome must not zoom the whole page out from under the canvas.
    on(window, "wheel", (e) => { if ((e.ctrlKey || e.metaKey) && !e.defaultPrevented) e.preventDefault(); }, { passive: false });
    on(viewport, "mousedown", (e) => { if (e.button === 1) e.preventDefault(); });
    on(viewport, "dblclick", this.onDoubleClick);
    on(viewport, "click", this.onClickCapture, { capture: true });
    on(viewport, "scroll", () => { viewport.scrollTop = 0; viewport.scrollLeft = 0; });
    on(world, "focusin", this.onFocusIn);
    on(window, "keydown", this.onKeyDown);
    on(window, "keyup", this.onKeyUp);
    on(window, "blur", () => this.setSpace(false));
    // Safari reports trackpad pinch as gesture events, not ctrl+wheel.
    let gestureZ = 1;
    on(viewport, "gesturestart" as keyof HTMLElementEventMap, (e) => { e.preventDefault(); gestureZ = this.target.z; });
    on(viewport, "gesturechange" as keyof HTMLElementEventMap, (e) => {
      e.preventDefault();
      const g = e as unknown as { scale: number; clientX: number; clientY: number };
      this.zoomTo(gestureZ * g.scale, g.clientX - this.vx, g.clientY - this.vy, 0);
    });

    this.cleanup.push(() => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener("resize", onResize);
    });
    this.layout();
    this.apply();
  }

  detach() {
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.layoutRaf);
    window.clearTimeout(this.settleTimer);
    this.raf = 0;
    this.layoutRaf = 0;
    this.gesture = null;
    this.touches.clear();
    this.viewport = this.world = this.grid = this.zoomLabel = null;
  }

  /* -------------------------------------------------------------- pointer */

  private recFor(el: Element | null): NodeRec | undefined {
    const id = el?.closest<HTMLElement>(".cnode")?.dataset.node;
    return id ? this.nodes.get(id) : undefined;
  }

  private capture(id: number) {
    try { this.viewport?.setPointerCapture(id); } catch { /* the pointer is already gone */ }
  }

  /** `lockY`: on a phone at 100% a mostly vertical swipe scrolls like a page and does not drift sideways. */
  private beginPan(e: PointerEvent, lockY = false) {
    this.coasting = false;
    this.target = { ...this.cam };
    this.userMoved = true;
    this.gesture = { type: "pan", id: e.pointerId, x: e.clientX, y: e.clientY, samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }], lockY };
    this.capture(e.pointerId);
    this.viewport?.classList.add("is-panning");
    this.start();
  }

  private beginNodeDrag(e: PointerEvent, rec: NodeRec) {
    this.gesture = { type: "node", id: e.pointerId, x: e.clientX, y: e.clientY, rec };
    this.capture(e.pointerId);
    rec.el.classList.add("is-dragging");
    rec.el.style.zIndex = String(++this.zTop);
    this.viewport?.classList.add("is-dragging-node");
  }

  private onPointerDown = (e: PointerEvent) => {
    this.lastPointerAt = performance.now();
    const t = e.target as Element;
    const bar = t.closest(".cnode-bar");
    const inNode = !!t.closest(".cnode");

    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        this.endGesture();
        for (const id of this.touches.keys()) this.capture(id);
        const [a, b] = [...this.touches.values()];
        this.coasting = false;
        this.userMoved = true;
        this.gesture = { type: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2 - this.vx, my: (a.y + b.y) / 2 - this.vy, cam: { ...this.cam } };
        this.start();
      } else if (this.touches.size === 1) {
        this.coasting = false;
        if (bar) {
          const rec = this.recFor(bar);
          if (rec) this.beginNodeDrag(e, rec);
        } else if (!inNode) this.beginPan(e);
        else this.gesture = { type: "maybe", id: e.pointerId, x: e.clientX, y: e.clientY, target: t };
      }
      return;
    }

    if (e.button === 1 || (e.button === 0 && this.space)) {
      e.preventDefault();
      this.beginPan(e);
    } else if (e.button === 0 && bar) {
      const rec = this.recFor(bar);
      if (rec) {
        e.preventDefault();
        this.beginNodeDrag(e, rec);
      }
    } else if (e.button === 0 && !inNode) {
      // Keep keyboard focus where it is, and do not start a text selection, while dragging the background.
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement && this.world?.contains(document.activeElement) && isEditable(document.activeElement)) document.activeElement.blur();
      this.beginPan(e);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === "touch" && this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.gesture;
    if (!g) return;

    if (g.type === "pinch") {
      if (this.touches.size < 2) return;
      const [a, b] = [...this.touches.values()];
      const z = clamp((g.cam.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist, MIN_ZOOM, MAX_ZOOM);
      const mx = (a.x + b.x) / 2 - this.vx;
      const my = (a.y + b.y) / 2 - this.vy;
      const wx = (g.mx - g.cam.x) / g.cam.z;
      const wy = (g.my - g.cam.y) / g.cam.z;
      this.cam = { x: mx - wx * z, y: my - wy * z, z };
      this.target = { ...this.cam };
      this.start();
      return;
    }
    if (e.pointerId !== g.id) return;

    if (g.type === "maybe") {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.hypot(dx, dy) < 8) return;
      const sideways = Math.abs(dx) > Math.abs(dy);
      // A swipe that belongs to the content (a carousel, a slider, a scrolling block) stays with the content.
      const owned = isEditable(g.target) || !!g.target.closest("[data-canvas-nopan], [role='slider']") || (sideways && !!g.target.closest(".flex-carousel")) || (this.viewport ? canScrollNatively(g.target, this.viewport, -dx, -dy) : false);
      if (owned) {
        this.gesture = null;
        return;
      }
      this.beginPan(e, this.compact && Math.abs(this.cam.z - 1) < 0.02 && Math.abs(dy) > Math.abs(dx) * 1.2);
      this.suppressClickUntil = performance.now() + 400;
      return;
    }

    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    g.x = e.clientX;
    g.y = e.clientY;
    if (g.type === "pan") {
      if (!g.lockY) this.cam.x += dx;
      this.cam.y += dy;
      this.target = { ...this.cam };
      g.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
      if (g.samples.length > 6) g.samples.shift();
      this.start();
    } else {
      const off = this.offsets.get(g.rec.id) ?? { dx: 0, dy: 0 };
      off.dx += dx / this.cam.z;
      off.dy += dy / this.cam.z;
      this.offsets.set(g.rec.id, off);
      g.rec.x += dx / this.cam.z;
      g.rec.y += dy / this.cam.z;
      g.rec.el.style.transform = `translate3d(${g.rec.x}px, ${g.rec.y}px, 0)`;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.touches.delete(e.pointerId);
    const g = this.gesture;
    if (!g) return;
    if (g.type === "pinch") {
      if (this.touches.size < 2) {
        this.gesture = null;
        this.settle();
      }
      return;
    }
    if (g.id !== e.pointerId) return;
    if (g.type === "pan" && e.type === "pointerup" && !this.reduce) {
      const last = g.samples[g.samples.length - 1];
      const first = g.samples.find((s) => last.t - s.t <= 90) ?? last;
      const dt = (last.t - first.t) / 1000;
      // A pause before letting go means "stop here", not "throw".
      if (dt > 0.012 && e.timeStamp - last.t < 60) {
        this.vel = { x: g.lockY ? 0 : (last.x - first.x) / dt, y: (last.y - first.y) / dt };
        const speed = Math.hypot(this.vel.x, this.vel.y);
        if (speed > 3600) {
          this.vel.x *= 3600 / speed;
          this.vel.y *= 3600 / speed;
        }
        this.coasting = speed > 90;
      }
    }
    this.endGesture();
    if (this.coasting) this.start();
    else this.settle();
  };

  private endGesture() {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    if (g.type === "node") {
      g.rec.el.classList.remove("is-dragging");
      this.viewport?.classList.remove("is-dragging-node");
    }
    if (g.type === "pan") this.viewport?.classList.remove("is-panning");
  }

  private onClickCapture = (e: MouseEvent) => {
    if (performance.now() < this.suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      this.suppressClickUntil = 0;
    }
  };

  /** Double-click a frame's title to send it back to its place in the layout. */
  private onDoubleClick = (e: MouseEvent) => {
    const bar = (e.target as Element).closest(".cnode-bar");
    const rec = this.recFor(bar);
    if (!rec || !this.offsets.has(rec.id)) return;
    this.offsets.delete(rec.id);
    this.layout();
  };

  /* ---------------------------------------------------------------- wheel */

  private onWheel = (e: WheelEvent) => {
    if (e.defaultPrevented) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.vh : 1;
    let dx = e.deltaX * unit;
    let dy = e.deltaY * unit;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const d = clamp(dy, -60, 60);
      this.zoomBy(Math.exp(-d * 0.0085), e.clientX - this.vx, e.clientY - this.vy, 26);
      return;
    }
    if (this.viewport && canScrollNatively(e.target as Element, this.viewport, dx, dy)) return;
    e.preventDefault();
    if (e.shiftKey && !dx) {
      dx = dy;
      dy = 0;
    }
    // Trackpads send many small deltas and want to be followed exactly; a wheel notch gets eased.
    const coarse = e.deltaMode !== 0 || Math.abs(dx) + Math.abs(dy) >= 60;
    this.panBy(-dx, -dy, coarse ? 16 : 0);
  };

  /* ------------------------------------------------------------- keyboard */

  private setSpace(on: boolean) {
    if (this.space === on) return;
    this.space = on;
    this.viewport?.classList.toggle("is-space", on);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (isEditable(t)) return;
    const el = t instanceof Element ? t : null;
    if (e.key === " ") {
      // Space on a control presses it. Anywhere else it arms the hand tool.
      if (el && el !== document.body && el !== this.viewport && el.closest("button, a, summary, [role='button'], [tabindex]:not([tabindex='-1'])")) return;
      e.preventDefault();
      this.setSpace(true);
      return;
    }
    if (el?.closest("[role='dialog'], [role='menu'], [role='listbox']")) return;
    const step = e.shiftKey ? 240 : 80;
    switch (e.key) {
      case "+":
      case "=":
        this.zoomBy(1.25);
        break;
      case "-":
      case "_":
        this.zoomBy(0.8);
        break;
      case "0":
        this.zoomTo(1);
        break;
      case "1":
        this.frame(undefined, { fit: "contain" });
        break;
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown":
        if (el?.closest("[role='radiogroup'], [role='tablist'], [role='slider'], .flex-carousel")) return;
        this.panBy(e.key === "ArrowLeft" ? step : e.key === "ArrowRight" ? -step : 0, e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " ") this.setSpace(false);
  };

  /** Keyboard focus that lands on something off screen pulls the camera over to it. */
  private onFocusIn = (e: FocusEvent) => {
    if (performance.now() - this.lastPointerAt < 500) return;
    const el = e.target as HTMLElement;
    if (!el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    // Where the element will be once the camera reaches its target, not where it is mid-glide.
    const { cam, target } = this;
    const k = target.z / cam.z;
    const left = (r.left - this.vx - cam.x) * k + target.x;
    const top = (r.top - this.vy - cam.y) * k + target.y;
    const w = r.width * k;
    const h = r.height * k;
    const m = 24;
    const ax0 = this.insets.left + m, ax1 = this.vw - this.insets.right - m;
    const ay0 = this.insets.top + m, ay1 = this.vh - this.insets.bottom - m;
    let dx = 0, dy = 0;
    if (left < ax0 || w > ax1 - ax0) dx = ax0 - left;
    else if (left + w > ax1) dx = ax1 - (left + w);
    if (top < ay0 || h > ay1 - ay0) dy = ay0 - top;
    else if (top + h > ay1) dy = ay1 - (top + h);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    this.panBy(dx, dy, 10);
  };
}

