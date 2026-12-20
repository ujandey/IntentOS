import { useEffect, useRef, useState } from "react";
import type { RunEvent, StatusResponse } from "../../shared/api";
import { api } from "../api";

const EXAMPLES = [
  { tag: "Tournament", text: "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple" },
  { tag: "Hinglish", text: "bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho" },
  { tag: "Shop", text: "Make a website for Mira Tea, filter under ₹100" },
  { tag: "Club page", text: "make a site for the Riverbend Pottery Club open studio with schedule, what to bring and directions, people should rsvp" },
];

interface Props {
  status: StatusResponse | null;
  initial: string;
  busy: boolean;
  events: RunEvent[];
  runId: string | null;
  error: string | null;
  lastError: string | null;
  projectId: string | null;
  onSubmit: (raw: string, mode: "auto" | "manual") => void;
  onCancel: () => void;
  onRecorded: () => void;
}

export function Composer({ status, initial, busy, events, runId, error, lastError, projectId, onSubmit, onCancel, onRecorded }: Props) {
  const [text, setText] = useState(initial);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setText(initial), [initial]);
  const manual = status ? status.mode === "manual" : false;
  const submit = () => text.trim() && !busy && onSubmit(text, "auto");

  return (
    <main className="composer" id="main">
      <h1>What do you want to make?</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="box">
          <label htmlFor="ask" className="visually-hidden">
            Describe what you want to make
          </label>
          <textarea
            id="ask"
            ref={area}
            value={text}
            maxLength={8000}
            placeholder="Say it however you like. Typos, Hinglish and pasted voice notes are fine."
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
            }}
            disabled={busy}
          />
          <div className="box-bar">
            <VoiceButton
              projectId={projectId}
              disabled={busy}
              onText={(t) => {
                setText((cur) => (cur.trim() ? `${cur.trim()} ${t}` : t));
                area.current?.focus();
              }}
            />
            <span className="spacer" />
            <span className="count num">{text.length > 3500 ? `${text.length} / 4000 read` : ""}</span>
            {busy ? (
              <button type="button" className="btn" onClick={onCancel} disabled={!runId}>
                Stop
              </button>
            ) : null}
            <button type="submit" className="btn primary" disabled={busy || !text.trim()}>
              {busy ? "Reading…" : "Show me directions"}
            </button>
          </div>
        </div>
      </form>
      {error || lastError ? (
        <p className="error" role="alert">
          {error ?? lastError}
        </p>
      ) : null}
      {busy ? <Progress events={events} /> : null}
      {manual && !busy ? (
        <p className="manual-note">
          No local model is running, so IntentOS reads your words with simple rules. Everything still works. For better understanding, install Ollama and run <code className="mono">ollama pull qwen3.5:4b</code>.
        </p>
      ) : null}
      {!busy ? (
        <section className="examples" aria-labelledby="ex-h">
          <h2 id="ex-h">Examples</h2>
          <ul>
            {EXAMPLES.map((ex) => (
              <li key={ex.tag}>
                <button
                  type="button"
                  onClick={() => {
                    setText(ex.text);
                    area.current?.focus();
                  }}
                >
                  <span className="ex-tag">{ex.tag}</span>
                  <span className="ex-text">{ex.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {!busy ? (
        <p className="recorded-link">
          Live model not answering during a demo?{" "}
          <button type="button" className="btn small quiet" onClick={onRecorded}>
            Open the recorded run
          </button>
        </p>
      ) : null}
    </main>
  );
}

export function Progress({ events }: { events: RunEvent[] }) {
  const shown = events.filter((e) => e.phase.startsWith("interpret") || e.phase === "directions" || e.phase === "build.assets");
  const t0 = shown[0] ? Date.parse(shown[0].at) : 0;
  return (
    <div className="progress" aria-live="polite">
      <ol>
        {shown.length === 0 ? <li><span className="t num">0.0 s</span><span>Starting</span></li> : null}
        {shown.map((e, i) => (
          <li key={`${e.runId}-${i}`}>
            <span className="t num">{((Date.parse(e.at) - t0) / 1000).toFixed(1)} s</span>
            <span>
              {e.message}
              {e.quantities.prompt_eval_count !== undefined && e.quantities.prompt_eval_count >= 0 ? (
                <span className="q">
                  {e.quantities.prompt_eval_count} tokens in, {e.quantities.eval_count} out, {e.quantities.wallMs} ms
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function VoiceButton({ onText, disabled, projectId }: { onText: (t: string) => void; disabled: boolean; projectId: string | null }) {
  const [state, setState] = useState<"idle" | "asking" | "recording" | "sending">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [dest, setDest] = useState("Cloudflare");
  const rec = useRef<MediaRecorder | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const supported = typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia;

  const start = async () => {
    setMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        if (blob.size > 8 * 1024 * 1024) {
          setMsg("That recording is over 8 MB. Try a shorter one, or type instead.");
          setState("idle");
          return;
        }
        setState("sending");
        try {
          const r = await api.voice(blob, projectId);
          if (r.text) onText(r.text);
          else setMsg("No words were heard. Try again or type instead.");
        } catch (e) {
          setMsg((e as Error).message);
        }
        setState("idle");
      };
      rec.current = mr;
      mr.start();
      setState("recording");
    } catch {
      setMsg("The microphone is not available. You can type instead.");
      setState("idle");
    }
  };

  const click = async () => {
    if (state === "recording") {
      rec.current?.stop();
      return;
    }
    try {
      const c = await api.voiceConsent();
      setDest(c.destination);
      if (!c.consented) {
        setState("asking");
        dialog.current?.showModal();
        return;
      }
    } catch {
      setMsg("Voice is not available right now. You can type instead.");
      return;
    }
    void start();
  };

  if (!supported) return null;
  return (
    <>
      <button type="button" className="btn" onClick={click} disabled={disabled || state === "sending"} aria-pressed={state === "recording"}>
        {state === "recording" ? "Stop recording" : state === "sending" ? "Turning speech into text…" : "Speak instead"}
      </button>
      {msg ? (
        <span className="notice" role="status">
          {msg}
        </span>
      ) : null}
      <dialog ref={dialog} aria-labelledby="voice-h" onClose={() => state === "asking" && setState("idle")}>
        <div className="dialog-body">
          <h2 id="voice-h">Send just this recording to Cloudflare?</h2>
          <p>
            Cloudflare ({dest}) turns it into text. Nothing else leaves this device: not your other words, not your project. It runs on a free quota, so it costs ₹0 while that quota lasts. The text comes back here for you to read and edit before anything happens.
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                dialog.current?.close();
                setState("idle");
              }}
            >
              Type instead
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={async () => {
                await api.setVoiceConsent(true).catch(() => undefined);
                dialog.current?.close();
                void start();
              }}
            >
              Send recordings
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
