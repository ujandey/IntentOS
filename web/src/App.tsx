import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClarifyAnswer, EngineId, IntentReport } from "../../shared/contract";
import { engines as fetchEngines, refine } from "./api";
import { Entry } from "./components/Entry";
import { Composer } from "./components/Composer";
import type { EngineStatus } from "./components/EngineSwitch";
import { Result } from "./components/Result";
import { Leaderboard } from "./components/Leaderboard";
import { applyTailor, detectWebIntent, tailorKit, type TailorChoice } from "../../shared/tailor";
import { TailorPanel, TailorPending, initialTailor, type TailorState } from "./tailor/TailorPanel";
import { Backdrop } from "./components/Backdrop";
import { Thinking } from "./components/Thinking";
import { Canvas, CanvasNode, type CanvasHandle } from "./canvas/Canvas";

/** Re-cut the prompt and kit from the user's tailoring choices. Pure, instant, no network. */
function tailored(report: IntentReport | null, t: TailorState | null): IntentReport | null {
  if (!report?.web || !t) return report;
  const choice: TailorChoice = { directionId: t.directionId, transcript: report.transcript, reference: t.reference, figma: t.figma, figmaUrl: t.figmaUrl.trim() || undefined };
  const prompt = applyTailor(report.web.basePrompt, choice);
  const files = tailorKit(choice);
  const kit = [...report.kit.filter((f) => !files.some((x) => x.path === f.path)), ...files];
  // Server counted exact tokens for its default plan; estimate the delta (about 4 characters per token) for the user's re-cut.
  const delta = Math.round((prompt.length - report.prompt.length) / 4);
  const refined = Math.max(1, report.tokens.refined + delta);
  const plan = Math.max(0, (report.tokens.plan ?? 0) + delta);
  const saved = report.tokens.raw - refined;
  return { ...report, prompt, kit, tokens: { ...report.tokens, refined, plan, saved, savedPct: report.tokens.raw ? Math.round((saved / report.tokens.raw) * 1000) / 10 : 0 } };
}

const NAME_KEY = "intentos.name";
const ENGINE_KEY = "intentos.engine";
type View = "compose" | "leaderboard";

export function App() {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [view, setView] = useState<View>("compose");
  const [transcript, setTranscript] = useState("");
  const [report, setReport] = useState<IntentReport | null>(null);
  const [answers, setAnswers] = useState<ClarifyAnswer[]>([]);
  const [engine, setEngine] = useState<EngineId>(() => {
    const saved = localStorage.getItem(ENGINE_KEY);
    return saved === "local" || saved === "gemini" || saved === "cloud" ? saved : "rules";
  });
  // Rules always works; the rest are probed. Nothing falls back silently: an engine that is down cannot be picked.
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({ rules: "up", cloud: "checking", local: "checking", gemini: "checking" });
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [publish, setPublish] = useState(false);
  const [reportEngine, setReportEngine] = useState<EngineId>("cloud");
  const [busy, setBusy] = useState<"refine" | "answer" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The last refine that failed, kept so the failure state can offer a retry. */
  const [pendingWeb, setPendingWeb] = useState(false);
  const [failed, setFailed] = useState<{ text: string; web: boolean } | null>(null);
  const [tailor, setTailor] = useState<TailorState | null>(null);
  const shown = useMemo(() => tailored(report, tailor), [report, tailor]);
  const resultRef = useRef<HTMLElement>(null);

  const canvasRef = useRef<CanvasHandle>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(200);
  const [notesOpen, setNotesOpen] = useState(false);
  // Below 1240px the view controls sit under the top bar, so frames start below them.
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 1239px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1239px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const notesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!report) return;
    resultRef.current?.focus({ preventScroll: true });
  }, [report]);

  // The dock floats over the canvas; the canvas needs its height to keep frames clear of it.
  const signedIn = Boolean(name);
  useLayoutEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const measure = () => setDockHeight(Math.round(el.getBoundingClientRect().height));
    measure();
    // The inset only matters when the camera frames nodes, so wait for the bar to stop growing
    // instead of re-rendering the whole canvas on every frame of its height animation.
    let timer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 240);
    });
    ro.observe(el);
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
    };
  }, [signedIn]);

  // What is on the canvas right now. When it changes, the camera glides to the new frames.
  const refiningNow = busy === "refine";
  const scene =
    !signedIn ? "entry"
    : view === "leaderboard" ? "leaderboard"
    : refiningNow ? "thinking"
    : report ? `result:${report.transcript}`
    : failed?.web ? "looks-error"
    : "welcome";
  const hasLooks = Boolean(report?.web && tailor);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (scene.startsWith("result:")) canvas.frame(["result", hasLooks ? "looks" : "prompt"]);
    else if (scene !== "entry") canvas.frame([scene]);
    // Framing follows the scene, not every re-render of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  useEffect(() => {
    if (!notesOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNotesOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!notesRef.current?.contains(e.target as Node)) setNotesOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [notesOpen]);

  useEffect(() => {
    fetchEngines().then(
      (r) => {
        setEngineStatus({ rules: "up", cloud: r.cloud.available ? "up" : "down", local: r.local.available ? "up" : "down", gemini: r.gemini?.available ? "up" : "down" });
        setVoiceAvailable(Boolean(r.voice?.available));
      },
      () => setEngineStatus({ rules: "up", cloud: "down", local: "down", gemini: "down" }),
    );
  }, []);

  const chosenEngine: EngineId = engine;

  if (!name) {
    return (
      <>
        <Backdrop mode="entry" />
        <Entry
          onSubmit={(n) => {
            localStorage.setItem(NAME_KEY, n);
            setName(n);
          }}
        />
      </>
    );
  }

  async function run(text: string, nextAnswers: ClarifyAnswer[], kind: "refine" | "answer", useEngine: EngineId) {
    setBusy(kind);
    setError(null);
    setFailed(null);
    if (kind === "refine") setPendingWeb(detectWebIntent(text));
    try {
      const r = await refine({ name, transcript: text, answers: nextAnswers.length ? nextAnswers : undefined, engine: useEngine }, publish);
      setAnswers(nextAnswers);
      setReportEngine(useEngine);
      setTailor((prev) => (r.web ? (prev && report?.transcript === r.transcript ? prev : initialTailor(r.web)) : null));
      setReport(r);
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      // A cancelled consent dialog is the user's choice, not a failure worth a retry state.
      if (kind === "refine" && !/cancelled\.$/i.test(message)) setFailed({ text, web: detectWebIntent(text) });
    } finally {
      setBusy(null);
    }
  }

  /** The brand goes home: back to the prompt view with the start frame, clearing the last result. A refine in flight is left alone. */
  function goHome() {
    setView("compose");
    if (busy) return;
    setTranscript("");
    setAnswers([]);
    setReport(null);
    setTailor(null);
    setFailed(null);
    setError(null);
    // Already home but panned away: the scene does not change, so glide back by hand once the start frame is mounted.
    requestAnimationFrame(() => canvasRef.current?.frame(["welcome"]));
  }

  const refining = busy === "refine";
  const retry = failed ? () => run(failed.text, [], "refine", chosenEngine) : undefined;

  let output: ReactNode;
  if (view === "leaderboard") {
    output = (
      <CanvasNode id="leaderboard" title="Leaderboard" width={980}>
        <Leaderboard me={name} />
      </CanvasNode>
    );
  } else if (refining) {
    output = pendingWeb ? (
      <CanvasNode id="thinking" title="Pick a look" width={920}>
        <TailorPending status="generating" />
      </CanvasNode>
    ) : (
      <CanvasNode id="thinking" title="The prompt" width={520}>
        <section className="card pending" aria-busy="true">
          <p className="pending-line"><Thinking label="Reading what you said" /></p>
          <p className="muted small pending-note">The prompt, the report and the kit appear here as frames you can move around.</p>
        </section>
      </CanvasNode>
    );
  } else if (report && shown) {
    output = (
      <Result
        ref={resultRef}
        report={shown}
        requested={reportEngine}
        tailor={report.web && tailor ? <TailorPanel key={report.transcript} web={report.web} transcript={report.transcript} state={tailor} rerunning={busy === "answer"} onChange={(update) => setTailor((prev) => (prev ? update(prev) : prev))} /> : undefined}
        answering={busy === "answer"}
        onAnswer={(a) => run(report.transcript, [...answers, a], "answer", reportEngine)}
      />
    );
  } else if (failed?.web) {
    output = (
      <CanvasNode id="looks-error" title="Pick a look" width={920}>
        <TailorPending status="error" onRetry={retry} />
      </CanvasNode>
    );
  } else {
    output = (
      <CanvasNode id="welcome" title="Start here" width={720}>
        <section className="card empty-out" aria-labelledby="empty-h">
          <h2 id="empty-h" className="empty-title">Say it badly.<br /><span>Hand over a spec.</span></h2>
          <ol className="empty-list">
            <li><span><strong>A prompt</strong> your coding agent can act on, ready to copy.</span></li>
            <li><span><strong>For websites, three looks</strong> to pick from, or your own reference. The prompt follows your pick.</span></li>
            <li><span><strong>What it understood</strong>, with your own words quoted as proof, and what it does not know.</span></li>
          </ol>
        </section>
      </CanvasNode>
    );
  }

  return (
    <>
      <Backdrop mode="app" />
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <button className="brand" onClick={goHome} aria-label="Intentos, go to the home page">
          <span className="brand-mark" aria-hidden="true" /> <span className="brand-name">intentos</span>
        </button>
        <nav aria-label="Main">
          <button className={view === "compose" ? "tab active" : "tab"} aria-current={view === "compose" ? "page" : undefined} onClick={() => setView("compose")}>
            Prompt
          </button>
          <button className={view === "leaderboard" ? "tab active" : "tab"} aria-current={view === "leaderboard" ? "page" : undefined} onClick={() => setView("leaderboard")}>
            Leaderboard
          </button>
        </nav>
        <div className="who">
          <span className="who-name" title={name}>{name}</span>
          <button
            className="link"
            onClick={() => {
              localStorage.removeItem(NAME_KEY);
              setName("");
              setPublish(false);
              setTranscript("");
              setAnswers([]);
              setReport(null);
              setTailor(null);
              setFailed(null);
              setError(null);
            }}
          >
            Change name
          </button>
        </div>
      </header>

      <Canvas ref={canvasRef} id="main" label={view === "leaderboard" ? "Leaderboard canvas" : "Prompt canvas"} insets={{ top: narrow ? 132 : 76, bottom: dockHeight }}>
        {output}
      </Canvas>

      <div className="shell-dock" ref={dockRef}>
        {view === "compose" && error && (
          <div className="alert shell-dock-alert" role="alert">
            <p><strong>That did not work.</strong> {error}</p>
            {retry && <button className="btn small" onClick={retry}>Try again</button>}
            <button className="btn small" onClick={() => { setError(null); setFailed(null); }}>Dismiss</button>
          </div>
        )}
        {view === "compose" && (
          <div className="shell-dock-composer">
            <Composer
              value={transcript}
              onChange={setTranscript}
              busy={refining}
              engine={chosenEngine}
              engineStatus={engineStatus}
              voiceAvailable={voiceAvailable}
              onEngineChange={(e) => {
                localStorage.setItem(ENGINE_KEY, e);
                setEngine(e);
              }}
              onRefine={() => run(transcript, [], "refine", chosenEngine)}
            />
          </div>
        )}
        <div className="shell-dock-meta" ref={notesRef}>
          <button type="button" className="shell-dock-notes-btn" aria-expanded={notesOpen} aria-controls="shell-dock-notes" onClick={() => setNotesOpen((o) => !o)}>
            Privacy and sharing
            {publish && <span className="shell-dock-on">Sharing on</span>}
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 7.5 6 4.5l3 3" /></svg>
          </button>
          <div id="shell-dock-notes" className="shell-dock-notes" hidden={!notesOpen}>
            <div className="privacy">
              <p>All options send your text through Cloudflare. Use Studio to keep a project on this computer.</p>
              <label className="check"><input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} /> Share my name, language and counts with the leaderboard if enabled</label>
            </div>
            <footer className="foot">
              <p>Token counts are estimates. Avoid entering private information.</p>
              <p>Built a page and want to know if people can use it? <a href="/playtest/">Run a phone playtest</a>.</p>
            </footer>
          </div>
        </div>
      </div>
    </>
  );
}

