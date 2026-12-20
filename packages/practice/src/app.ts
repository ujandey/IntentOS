import type { Palette } from "@intentos/contracts";
import { createState, FIXED_DT, reset, step, stepSpeed, type SimEvent, type SimState } from "./sim";
import { CAMERA_ORDER, createView2D, type CameraPreset, type View } from "./view";
import { shuttleHitWav } from "./wav";

interface Config {
  palette: Palette;
  title: string;
  seed: number;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

const SWING_TEXT: Record<string, string> = { hit: "Clean hit", early: "Too early", late: "Too late", miss: "Swing and a miss" };
const RESULT_TEXT: Record<string, string> = { in: "In. Rally continues", out: "Out", net: "Into the net", missed: "Missed. New serve coming" };

async function boot() {
  const cfg = JSON.parse($("practice-config").textContent ?? "{}") as Config;
  const params = new URLSearchParams(location.search);
  const testMode = params.has("test");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = $<HTMLCanvasElement>("stage");
  const statusEl = $("status");
  const notes = $("notes");
  const note = (id: string, text: string) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("p");
      el.id = id;
      el.className = "note";
      notes.append(el);
    }
    el.textContent = text;
  };

  let view: View | null = null;
  let fallbackReason = "";
  if (webglAvailable()) {
    try {
      const { createView3D } = await import("./scene");
      view = createView3D(canvas, cfg.palette, { reducedMotion });
    } catch (err) {
      fallbackReason = (err as Error).message;
      view = null;
    }
  } else fallbackReason = "WebGL unavailable";
  if (!view) {
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    view = createView2D(fresh, cfg.palette, () => {
      const notesBox = document.getElementById("notes")!.getBoundingClientRect();
      const statusBox = document.getElementById("status")!.getBoundingClientRect();
      const foot = document.querySelector(".bottom")!.getBoundingClientRect();
      return { top: Math.max(notesBox.bottom, statusBox.bottom), bottom: window.innerHeight - foot.top };
    });
    document.documentElement.dataset.mode = "2d";
    note("fallback-note", "3D not available on this device, showing the 2D drill.");
    const glb = $<HTMLButtonElement>("glb");
    glb.disabled = true;
    glb.textContent = "3D model export needs WebGL";
  } else document.documentElement.dataset.mode = "3d";
  const stage = $<HTMLCanvasElement>("stage");

  let state: SimState = createState({ seed: cfg.seed });
  let manual = false;
  let soundOn = true;
  let audio: { ctx: AudioContext; buf: AudioBuffer | null } | null = null;
  let audioBlocked = false;
  let camera: CameraPreset = "behind";
  const errors: string[] = [];

  const blockedAudio = (why: string) => {
    audioBlocked = true;
    note("sound-note", `Sound is blocked on this device (${why}). Playing silently.`);
  };
  const ensureAudio = () => {
    if (audio || audioBlocked || !soundOn) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return blockedAudio("no Web Audio");
    try {
      const ctx = new Ctor();
      audio = { ctx, buf: null };
      const bytes = shuttleHitWav();
      ctx
        .decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
        .then((buf) => {
          if (audio) audio.buf = buf;
        })
        .catch(() => blockedAudio("could not decode the sound"));
      ctx.resume().then(
        () => {
          if (ctx.state !== "running") blockedAudio("the browser kept audio paused");
        },
        () => blockedAudio("the browser kept audio paused"),
      );
    } catch {
      blockedAudio("audio could not start");
    }
  };
  const playHit = () => {
    if (!soundOn || !audio?.buf || audio.ctx.state !== "running") return;
    const src = audio.ctx.createBufferSource();
    src.buffer = audio.buf;
    src.connect(audio.ctx.destination);
    src.start();
  };

  const scoreEls = { points: $("s-points"), rally: $("s-rally"), best: $("s-best"), misses: $("s-misses") };
  let shown = "";
  const hud = () => {
    const sc = state.score;
    const key = `${sc.points}|${sc.rally}|${sc.best}|${sc.misses}|${state.speed}`;
    if (key !== shown) {
      shown = key;
      scoreEls.points.textContent = String(sc.points);
      scoreEls.rally.textContent = String(sc.rally);
      scoreEls.best.textContent = String(sc.best);
      scoreEls.misses.textContent = String(sc.misses);
      $("speed-value").textContent = `${state.speed.toFixed(2)}x`;
    }
  };
  const onEvents = (events: SimEvent[]) => {
    for (const e of events) {
      if (e.type === "swing") {
        statusEl.textContent = SWING_TEXT[e.outcome] ?? e.outcome;
        statusEl.dataset.kind = e.outcome;
        if (e.outcome === "hit") playHit();
      } else if (e.type === "land") {
        statusEl.textContent = RESULT_TEXT[e.result] ?? e.result;
        statusEl.dataset.kind = e.result;
      } else if (e.type === "serve" && state.score.serves <= 1 && !statusEl.dataset.kind) {
        statusEl.textContent = "Shuttle on its way. Swing when it reaches the ring";
      }
    }
  };
  const advance = (dt: number) => {
    state = step(state, {}, dt);
    onEvents(state.events);
  };
  let swings = 0;
  const swing = () => {
    swings++;
    ensureAudio();
    state = step(state, { swing: true }, 0);
    onEvents(state.events);
    hud();
  };
  const doReset = () => {
    state = reset(state);
    statusEl.textContent = "Reset. New serve coming";
    statusEl.dataset.kind = "";
    hud();
  };
  const setCamera = (p: CameraPreset) => {
    if (view!.kind !== "3d") return;
    camera = p;
    view!.setCamera(p);
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-camera]")) b.setAttribute("aria-pressed", String(b.dataset.camera === p));
  };
  const speed = (d: 1 | -1) => {
    state = stepSpeed(state, d);
    hud();
  };

  let lastW = 0;
  let lastH = 0;
  const fit = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w === lastW && h === lastH) return;
    lastW = w;
    lastH = h;
    view!.resize(w, h, window.devicePixelRatio || 1);
  };
  window.addEventListener("resize", fit);
  fit();

  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    swing();
  });
  $("swing").addEventListener("click", swing);
  $("reset").addEventListener("click", doReset);
  $("speed-down").addEventListener("click", () => speed(-1));
  $("speed-up").addEventListener("click", () => speed(1));
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-camera]")) b.addEventListener("click", () => setCamera(b.dataset.camera as CameraPreset));
  const soundBtn = $<HTMLButtonElement>("sound");
  soundBtn.addEventListener("click", () => {
    soundOn = !soundOn;
    soundBtn.setAttribute("aria-pressed", String(soundOn));
    soundBtn.textContent = soundOn ? "Sound on" : "Sound off";
    if (soundOn) ensureAudio();
  });
  const glbBtn = $<HTMLButtonElement>("glb");
  const exportGlb = async (): Promise<ArrayBuffer | null> => {
    if (!view!.exportGlb) return null;
    glbBtn.disabled = true;
    try {
      return await view!.exportGlb();
    } finally {
      glbBtn.disabled = false;
    }
  };
  glbBtn.addEventListener("click", async () => {
    try {
      const buf = await exportGlb();
      if (!buf) return;
      const url = URL.createObjectURL(new Blob([buf], { type: "model/gltf-binary" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "intentos-practice-court.glb";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      statusEl.textContent = `3D model saved (${Math.round(buf.byteLength / 1024)} KB)`;
    } catch (err) {
      note("glb-note", `Export failed: ${(err as Error).message}`);
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    const onControl = !!t && t !== document.body && t.id !== "swing" && t.closest("button, summary, a, input") !== null;
    if (e.key === " " || e.key === "Enter") {
      if (onControl) return;
      e.preventDefault();
      if (!e.repeat) swing();
    } else if (e.key === "r" || e.key === "R") doReset();
    else if (e.key === "1" || e.key === "2" || e.key === "3") setCamera(CAMERA_ORDER[Number(e.key) - 1]!);
    else if (e.key === "+" || e.key === "=") speed(1);
    else if (e.key === "-" || e.key === "_" || e.key === "\u2212") speed(-1);
  });

  let frames = 0;
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!manual) advance(dt);
    fit();
    try {
      view!.render(state, dt);
    } catch (err) {
      errors.push((err as Error).message);
    }
    hud();
    frames++;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  hud();
  setCamera(camera);
  document.documentElement.classList.add("ready");

  if (testMode) {
    (window as unknown as { __practice: unknown }).__practice = {
      mode: () => view!.kind,
      fallbackReason: () => fallbackReason,
      state: () => JSON.parse(JSON.stringify(state)) as SimState,
      manual(on: boolean) {
        manual = on;
      },
      seed(seed: number) {
        state = createState({ seed, speed: state.speed });
        hud();
      },
      advance(seconds: number) {
        const n = Math.round(seconds / FIXED_DT);
        for (let i = 0; i < n; i++) advance(FIXED_DT);
        hud();
        return state.t;
      },
      advanceUntil(target: number) {
        let guard = 0;
        while (state.t < target - 1e-9 && guard++ < 100_000) advance(FIXED_DT);
        hud();
        return state.t;
      },
      swing,
      swings: () => swings,
      reset: doReset,
      frames: () => frames,
      errors: () => errors.slice(),
      meshCount: () => view!.meshCount(),
      cameraSettled: () => view!.settled(),
      reducedMotion: () => reducedMotion,
      canvasSize: () => {
        const c = document.getElementById("stage") as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        return { cssW: r.width, cssH: r.height, w: c.width, h: c.height, dpr: window.devicePixelRatio || 1 };
      },
      audioBlocked: () => audioBlocked,
      async glbBytes() {
        const buf = await exportGlb();
        return buf ? buf.byteLength : 0;
      },
    };
  }
}

boot().catch((err) => {
  const el = document.getElementById("status");
  if (el) el.textContent = `The practice scene could not start: ${(err as Error).message}`;
});
