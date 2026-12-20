import { Suspense, useEffect, useRef, useState } from "react";
import type { EngineId, Language } from "../../../shared/contract";
import { transcribe } from "../api";
import { earcon } from "../earcons";
import { SILENCE_MS, useRecorder } from "../useRecorder";
import { SAMPLES } from "../samples";
import { Cancel01Icon, File02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { DockDoom } from "./DockDoom";
import PromptBar, { type PromptBarCommand, type PromptBarSource } from "../vendor/reactbits/PromptBar";
import { ENGINE_OPTIONS, ENGINE_STATE_LABEL, engineNote, type EngineStatus } from "./EngineSwitch";
import { MicButton } from "./MicButton";
import { SignButton, SignPanel } from "../sign/SignButton";
import { Thinking } from "./Thinking";
import { LANGUAGE_NAMES } from "./labels";
import "./composer.css";

const AUTO_STOP_KEY = "intentos.autostop";

const preview = (text: string) => text.replace(/\s+/g, " ").slice(0, 90);
// The samples are offered three ways: chips in the bar (wide screens), the plus menu, and "/" at the start of the text.
const SAMPLE_SOURCES: PromptBarSource[] = SAMPLES.map((s) => ({ key: s.id, name: s.label, description: preview(s.text), icon: File02Icon }));
const SAMPLE_COMMANDS: PromptBarCommand[] = SAMPLES.map((s) => ({ key: s.id, name: `/${s.id}`, description: s.label }));

interface Props {
  value: string;
  onChange: (v: string) => void;
  busy: boolean;
  engine: EngineId;
  engineStatus: EngineStatus;
  /** A voice provider (ElevenLabs or Workers AI) is enabled on the server. */
  voiceAvailable: boolean;
  onEngineChange: (e: EngineId) => void;
  onRefine: () => void;
}

export function Composer({ value, onChange, busy, engine, engineStatus, voiceAvailable, onEngineChange, onRefine }: Props) {
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [heard, setHeard] = useState<Language | null>(null);
  const [lastHeard, setLastHeard] = useState<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const addText = (text: string) => {
    const current = valueRef.current.trim();
    onChange(current ? `${current} ${text}` : text);
  };
  const [signOpen, setSignOpen] = useState(false);
  const signButton = useRef<HTMLButtonElement>(null);
  const closeSign = () => {
    setSignOpen(false);
    signButton.current?.focus();
  };
  const [autoStop, setAutoStop] = useState(() => localStorage.getItem(AUTO_STOP_KEY) !== "off");

  const rec = useRecorder(async (blob) => {
    setTranscribing(true);
    setMicError(null);
    try {
      const r = await transcribe(blob);
      const text = r.text.trim();
      if (!text) {
        earcon("error");
        setMicError("I did not catch any words. Try again, a little closer to the mic.");
      } else {
        earcon("done");
        addText(text);
        setHeard(r.language);
        setLastHeard(text);
      }
    } catch (e) {
      earcon("error");
      setMicError(`Transcription failed: ${(e as Error).message}`);
    } finally {
      setTranscribing(false);
    }
  }, undefined, autoStop ? SILENCE_MS : null);

  const wasRecording = useRef(false);
  useEffect(() => {
    const recording = rec.state === "recording";
    if (recording !== wasRecording.current) earcon(recording ? "start" : "stop");
    wasRecording.current = recording;
  }, [rec.state]);

  const recRef = useRef(rec);
  recRef.current = rec;
  const blocked = busy || transcribing || !voiceAvailable;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "m" || blocked) return;
      e.preventDefault();
      const r = recRef.current;
      if (r.state === "recording" || r.state === "requesting") r.stop();
      else void r.start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blocked]);

  const status =
    rec.state === "recording"
      ? autoStop
        ? "Recording. I will stop when you stop talking, or press Control M."
        : "Recording. Release, or press again, to stop."
      : rec.state === "requesting"
        ? "Asking for microphone access."
        : transcribing
          ? "Transcribing your recording."
          : lastHeard
            ? `Heard: ${lastHeard}`
          : rec.state === "denied"
            ? "Microphone access was blocked. Allow it in your browser's site settings, or type instead."
            : rec.state === "unsupported"
              ? "This browser cannot record audio here. Type instead."
              : rec.state === "error"
                ? "No microphone was found. Type instead."
                : "Hold to talk, tap to start, or press Control M from anywhere. English, Hindi or Hinglish.";

  // No silent fallback: an engine that is not up cannot be used, and the Refine button says so by being disabled.
  const canRefine = engineStatus[engine] === "up" && value.trim().length > 0 && !busy && !transcribing && rec.state !== "recording";

  const recording = rec.state === "recording";
  const capturing = recording || rec.state === "requesting";
  const thinking = transcribing || busy;
  const note = engineNote(engineStatus);
  const loadSample = (id: string) => {
    const sample = SAMPLES.find((s) => s.id === id);
    if (!sample) return;
    onChange(sample.text);
    setHeard(null);
  };

  return (
    <section className="dock" aria-labelledby="compose-h" data-recording={recording ? "" : undefined} data-busy={thinking ? "" : undefined}>
      <DockDoom />
      <h2 id="compose-h" className="dock-sr">What do you want built?</h2>
      <label htmlFor="transcript" className="dock-sr">Transcript (edit before refining)</label>

      {signOpen && (
        <Suspense fallback={null}>
          <SignPanel
            onClose={closeSign}
            onUse={(text) => {
              addText(text);
              setHeard(null);
              closeSign();
            }}
          />
        </Suspense>
      )}

      <div className="dock-row">
        <MicButton
          state={rec.state}
          busy={transcribing}
          unavailable={!voiceAvailable}
          onStart={rec.start}
          onStop={rec.stop}
          levelRef={rec.levelRef}
          phase={recording ? "listening" : rec.state === "requesting" || thinking ? "thinking" : "idle"}
        />
        <SignButton ref={signButton} open={signOpen} onToggle={() => (signOpen ? closeSign() : setSignOpen(true))} />
        <PromptBar
          className="dock-bar"
          width="100%"
          radius={20}
          maxRows={5}
          background="#0e1424"
          color="#f6f8ff"
          menuBackground="#0e1424"
          sparkColor="#38bdf8"
          placeholder={recording ? "Listening…" : "Speak, or type here. Ramble. That is the point."}
          value={value}
          onValueChange={onChange}
          inputProps={{ id: "transcript", dir: "auto" }}
          canSend={canRefine}
          onSend={onRefine}
          sendLabel="Refine"
          working={busy}
          busy={capturing}
          onStop={rec.stop}
          stopLabel="Finish recording"
          lit={recording || thinking}
          sparkLevelRef={recording ? rec.levelRef : undefined}
          efforts={[]}
          sources={SAMPLE_SOURCES}
          commands={SAMPLE_COMMANDS}
          atTrigger={false}
          slashAtStart
          onPick={(_kind, row) => {
            loadSample(row.key);
            return true;
          }}
          addLabel="Try a sample transcript"
          sourcesLabel="Sample transcripts"
          commandsLabel="Sample transcripts"
          models={ENGINE_OPTIONS.map((o) => ({
            key: o.id,
            name: o.label,
            tag: ENGINE_STATE_LABEL[engineStatus[o.id]],
            disabled: engineStatus[o.id] !== "up",
          }))}
          model={engine}
          onModelChange={(key) => {
            const picked = ENGINE_OPTIONS.find((o) => o.id === key);
            if (picked && engineStatus[picked.id] === "up") onEngineChange(picked.id);
          }}
          modelsLocked={busy}
          modelLabel="Choose engine"
          modelsLabel="Engine"
          modelNote={note}
          tools={
            <>
              {!value && (
                <div className="dock-samples" role="group" aria-label="Sample transcripts">
                  <span className="dock-samples-label" aria-hidden="true">Or try</span>
                  {SAMPLES.map((s) => (
                    <button key={s.id} type="button" className="dock-chip" onClick={() => loadSample(s.id)}>
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {value && !busy && (
                <button
                  type="button"
                  className="prompt-bar__tool dock-clear"
                  aria-label="Clear"
                  title="Clear"
                  onClick={() => { onChange(""); setHeard(null); setLastHeard(null); }}
                >
                  <HugeiconsIcon icon={Cancel01Icon} size={17} strokeWidth={2} />
                </button>
              )}
            </>
          }
        />
      </div>

      <div className="dock-foot">
        <div className="dock-status-wrap">
          {thinking && <Thinking compact label={transcribing ? "Transcribing your recording" : "Refining your transcript"} />}
          <p className="dock-status" data-live={recording ? "" : undefined} role="status" aria-live="polite">
            {recording && <span className="dock-rec-dot" aria-hidden="true" />}
            {thinking ? "" : voiceAvailable ? status : "Voice is not set up on this server. Type instead."}
          </p>
        </div>
        {heard && <span className="dock-badge">Heard: {LANGUAGE_NAMES[heard]}</span>}
        <label className="dock-check" title="Stop recording when I stop talking">
          <input
            type="checkbox"
            checked={autoStop}
            onChange={(e) => {
              setAutoStop(e.target.checked);
              localStorage.setItem(AUTO_STOP_KEY, e.target.checked ? "on" : "off");
            }}
          />
          Stop when I stop talking
        </label>
      </div>
      {note && engineStatus[engine] !== "up" && <p className="dock-note">{note}</p>}
      {micError && <p className="dock-error" role="alert">{micError}</p>}
    </section>
  );
}
