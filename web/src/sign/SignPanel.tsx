import { useEffect, useRef, useState } from "react";
import { Cancel01Icon, Delete02Icon, SpaceIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { SignSet } from "./classifier";
import { loadSignEngine, type Hand, type SignEngine } from "./engine";
import { HOLD_MS, initialHold, stepHold, type HoldState } from "./hold";
import "./sign.css";

type Cam = "idle" | "starting" | "on" | "paused" | "denied" | "none" | "busy" | "unsupported" | "error";
type Model = { state: "loading" } | { state: "ready"; engine: SignEngine } | { state: "failed"; message: string };

interface Reading {
  label: string | null;
  confidence: number;
  progress: number;
  hands: number;
  latched: boolean;
}

const CAM_MESSAGES: Partial<Record<Cam, string>> = {
  denied: "Camera access was blocked. Allow it in your browser's site settings, then try again. Typing always works.",
  none: "No camera was found on this device. Typing always works.",
  busy: "The camera is in use by another app. Close it there, then try again.",
  unsupported: "This browser cannot use the camera here. It needs a secure (https) page.",
  error: "The camera could not start. Try again, or type instead.",
  paused: "The camera turned off while this tab was hidden.",
};

const SETS: { id: SignSet; label: string }[] = [
  { id: "letters", label: "A–Z" },
  { id: "numbers", label: "1–9" },
  { id: "both", label: "Both" },
];

function camError(e: unknown): Cam {
  const name = (e as DOMException)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "error";
}

function cssVar(el: Element, name: string, fallback: string) {
  return getComputedStyle(el).getPropertyValue(name).trim() || fallback;
}

function drawHands(canvas: HTMLCanvasElement, hands: Hand[], connections: { start: number; end: number }[], accent: string, ink: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  const unit = Math.max(w, h) / 640;
  hands.forEach((hand, i) => {
    const pts = hand.landmarks;
    ctx.globalAlpha = i === 0 ? 1 : 0.4;
    ctx.lineCap = "round";
    ctx.lineWidth = 3 * unit;
    ctx.strokeStyle = accent;
    ctx.beginPath();
    for (const c of connections) {
      const a = pts[c.start];
      const b = pts[c.end];
      if (!a || !b) continue;
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
    }
    ctx.stroke();
    ctx.fillStyle = ink;
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 3.2 * unit, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
}

interface Props {
  onUse: (text: string) => void;
  onClose: () => void;
}

export default function SignPanel({ onUse, onClose }: Props) {
  const [model, setModel] = useState<Model>({ state: "loading" });
  const [cam, setCam] = useState<Cam>("idle");
  const [set, setSet] = useState<SignSet>("letters");
  const [text, setText] = useState("");
  const [reading, setReading] = useState<Reading | null>(null);
  const [typed, setTyped] = useState<{ label: string; n: number } | null>(null);
  const [announce, setAnnounce] = useState("");
  const panelRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const setRef = useRef(set);
  setRef.current = set;

  const loadModel = () => {
    setModel({ state: "loading" });
    loadSignEngine().then(
      (engine) => setModel({ state: "ready", engine }),
      (e: Error) => setModel({ state: "failed", message: e.message || String(e) }),
    );
  };
  // Start downloading the tracker as soon as the panel opens, so it is ready by the time the camera is.
  useEffect(loadModel, []);

  const stopCamera = (next: Cam = "idle") => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setReading(null);
    setCam(next);
  };

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) return setCam("unsupported");
    setCam("starting");
    try {
      // 640x480 matches the upstream webcam frames; the features depend on the frame's aspect ratio.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, aspectRatio: { ideal: 4 / 3 }, facingMode: "user" },
        audio: false,
      });
      if (!panelRef.current) return stream.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (streamRef.current === stream) stopCamera("error");
      });
      setCam("on");
      setAnnounce("Camera on. Hold a sign steady to type it.");
    } catch (e) {
      setCam(camError(e));
    }
  }

  // Tracks stop when the panel closes and when the tab is hidden.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && streamRef.current) stopCamera("paused");
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    startRef.current?.focus();
  }, []);

  // The Start button disappears once the camera is on; keep focus in the panel rather than losing it to the page.
  useEffect(() => {
    if (cam === "on" && !panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
  }, [cam]);

  // Escape closes the panel when focus is in it, or nowhere in particular.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const at = document.activeElement;
      if (at && at !== document.body && !panelRef.current?.contains(at)) return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // The recognition loop.
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (cam !== "on" || !video || !canvas || !streamRef.current) return;
    video.srcObject = streamRef.current;
    void video.play().catch(() => {});
    if (model.state !== "ready") return;
    const engine = model.engine;
    const panel = panelRef.current!;
    const accent = cssVar(panel, "--signal", "#fff");
    const ink = cssVar(panel, "--paper", "#fff");
    let hold: HoldState = initialHold();
    let raf = 0;
    let lastTime = -1;
    let shown = "";
    let count = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (video.readyState < 2 || video.currentTime === lastTime) return;
      lastTime = video.currentTime;
      if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
      if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
      let hands: Hand[];
      try {
        hands = engine.read(video, performance.now(), setRef.current);
      } catch {
        return;
      }
      drawHands(canvas, hands, engine.connections, accent, ink);
      const top = hands[0] ?? null;
      const step = stepHold(hold, top?.label ?? null, top?.confidence ?? 0, performance.now());
      hold = step.state;
      if (step.commit) {
        const sign = step.commit;
        setText((t) => t + sign.toLowerCase());
        setTyped({ label: sign, n: ++count });
        setAnnounce(`Typed ${sign}`);
        navigator.vibrate?.(12);
      }
      const next: Reading = {
        label: top?.label ?? null,
        confidence: top?.confidence ?? 0,
        progress: step.progress,
        hands: hands.length,
        latched: !!hold.latched && hold.latched === hold.label,
      };
      const key = `${next.label}|${next.confidence.toFixed(2)}|${next.progress.toFixed(2)}|${next.hands}|${next.latched}`;
      if (key !== shown) {
        shown = key;
        setReading(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [cam, model]);

  const edit = (fn: (t: string) => string, said: string) => {
    setText(fn);
    setAnnounce(said);
  };
  const use = () => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean) onUse(clean);
  };

  const live = cam === "on";
  const ready = model.state === "ready";
  const glyph = reading?.label && reading.confidence >= 0.3 ? reading.label : null;
  const hint = !live
    ? null
    : !ready
      ? "Loading the sign model…"
      : !reading || reading.hands === 0
        ? "Show one hand to the camera, palm facing it."
        : reading.latched
          ? "Typed. Change sign, or lower your hand to repeat it."
          : reading.progress > 0
            ? "Hold steady…"
            : "Not sure yet. Try holding the sign more clearly.";

  return (
    <section ref={panelRef} id="sign-panel" className="sign-panel" aria-labelledby="sign-panel-h" tabIndex={-1}>
      <header className="sign-head">
        <h3 id="sign-panel-h">Sign to type</h3>
        <span className="sign-chip">Indian Sign Language · fingerspelling</span>
        <button type="button" className="sign-icon-btn" aria-label="Close sign input" title="Close (Esc)" onClick={onClose}>
          <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={2} />
        </button>
      </header>

      <div className="sign-body">
        <div className="sign-stage" data-live={live ? "" : undefined} data-loading={live && !ready ? "" : undefined}>
          <div className="sign-mirror">
            <video ref={videoRef} muted playsInline aria-label="Your camera, mirrored" />
            <canvas ref={canvasRef} aria-hidden="true" />
          </div>

          {!live && (
            <div className="sign-start">
              {CAM_MESSAGES[cam] ? (
                <p className="sign-msg" role={cam === "paused" ? undefined : "alert"}>{CAM_MESSAGES[cam]}</p>
              ) : (
                <p className="sign-lede">Spell with ISL letters and numbers. Hold each sign steady to type it.</p>
              )}
              <button ref={startRef} type="button" className="sign-btn sign-btn--primary" onClick={startCamera} disabled={cam === "starting" || cam === "unsupported" || cam === "none"}>
                {cam === "starting" ? "Starting camera…" : cam === "idle" ? "Turn on camera" : "Try again"}
              </button>
              <p className="sign-note">Video stays on this device: recognition runs in your browser and no frames are uploaded.</p>
            </div>
          )}

          {live && (
            <div className="sign-reading" aria-hidden="true">
              <svg className="sign-ring" viewBox="0 0 100 100">
                <circle className="sign-ring-track" cx="50" cy="50" r="44" pathLength={1} />
                <circle className="sign-ring-conf" cx="50" cy="50" r="38" pathLength={1} style={{ strokeDashoffset: 1 - (glyph ? reading!.confidence : 0) }} />
                <circle className="sign-ring-hold" cx="50" cy="50" r="44" pathLength={1} style={{ strokeDashoffset: 1 - (reading?.progress ?? 0) }} />
              </svg>
              <span className="sign-glyph" data-empty={glyph ? undefined : ""}>{glyph ?? "·"}</span>
              <span className="sign-conf">{glyph ? `${Math.round(reading!.confidence * 100)}%` : "—"}</span>
            </div>
          )}
          {live && typed && (
            <span key={typed.n} className="sign-typed" aria-hidden="true">{typed.label}</span>
          )}
          {live && hint && <p className="sign-hint">{hint}</p>}
        </div>

        <div className="sign-side">
          <div className="sign-sets" role="radiogroup" aria-label="Signs to read">
            {SETS.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={set === s.id} className="sign-set" onClick={() => setSet(s.id)}>
                {s.label}
              </button>
            ))}
          </div>

          <div className="sign-tape" aria-label="Signed text">
            <p className="sign-text" data-empty={text ? undefined : ""}>
              {text || "Hold a sign to type here"}
              <span className="sign-caret" aria-hidden="true" />
            </p>
          </div>

          <div className="sign-actions">
          <div className="sign-keys" role="group" aria-label="Edit signed text">
            <button type="button" className="sign-btn" aria-label="Space" title="Space" onClick={() => edit((t) => (t && !t.endsWith(" ") ? `${t} ` : t), "Space")} disabled={!text || text.endsWith(" ")}>
              <HugeiconsIcon icon={SpaceIcon} size={17} strokeWidth={2} /> <span className="sign-key-label">Space</span>
            </button>
            <button type="button" className="sign-btn" aria-label="Delete last character" title="Delete last character" onClick={() => edit((t) => t.slice(0, -1), "Deleted one character")} disabled={!text}>
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z" />
                <path d="m12 9 5 6m0-6-5 6" />
              </svg>
              <span className="sign-key-label">Delete</span>
            </button>
            <button type="button" className="sign-btn" aria-label="Clear all" title="Clear all" onClick={() => edit(() => "", "Cleared")} disabled={!text}>
              <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={2} /> <span className="sign-key-label">Clear</span>
            </button>
          </div>

          <button type="button" className="sign-btn sign-btn--primary sign-use" onClick={use} disabled={!text.trim()}>
            <HugeiconsIcon icon={Tick02Icon} size={18} strokeWidth={2.2} /> Use this text
          </button>
          </div>

          {model.state === "failed" && (
            <div className="sign-msg" role="alert">
              The sign model could not load ({model.message}). Check your connection.{" "}
              <button type="button" className="sign-link" onClick={loadModel}>Retry</button>
            </div>
          )}
          {model.state === "loading" && !live && <p className="sign-note">Preparing the hand tracker (up to about 20 MB, first time only)…</p>}
          <p className="sign-note">
            Hold each sign about {HOLD_MS / 1000} s. It can misread: check the text before using it. Model:{" "}
            <a href="https://github.com/irfansipai/isl-sign-recognition" target="_blank" rel="noreferrer">isl-sign-recognition</a>.
          </p>
        </div>
      </div>
      <p className="sign-sr" role="status" aria-live="polite">{announce}</p>
    </section>
  );
}
