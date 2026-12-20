import { useRef } from "react";
import type { RecorderState } from "../useRecorder";
import SignalOrb from "../vendor/reactbits/SignalOrb";

export type OrbPhase = "idle" | "listening" | "thinking" | "speaking";

interface Props {
  state: RecorderState;
  busy: boolean;
  /** Voice input cannot be used at all (no provider on the server). */
  unavailable?: boolean;
  onStart: () => void;
  onStop: () => void;
  /** What the voice assistant is actually doing; drives the orb. */
  phase: OrbPhase;
  levelRef: { current: number };
}

const HOLD_MS = 350;

/** The assistant orb. It is the voice button: hold to talk, tap to toggle. */
export function MicButton({ state, busy, unavailable = false, onStart, onStop, phase, levelRef }: Props) {
  const pressedAt = useRef(0);
  const fromPointer = useRef(false);
  const recording = state === "recording" || state === "requesting";
  const off = unavailable || state === "unsupported";
  const disabled = busy || off;

  const label = unavailable
    ? "Voice input is not set up"
    : busy
      ? "Transcribing"
      : state === "requesting"
        ? "Waiting for microphone"
        : state === "recording"
          ? "Stop recording"
          : "Start recording";

  return (
    <button
      type="button"
      className="dock-orb"
      data-phase={phase}
      data-on={recording ? "" : undefined}
      data-off={off ? "" : undefined}
      aria-pressed={recording}
      aria-label={label}
      title={off ? label : recording ? "Stop recording" : "Hold to talk, or tap to start (Control+M)"}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        fromPointer.current = true;
        if (recording) {
          pressedAt.current = 0;
          onStop();
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        pressedAt.current = Date.now();
        onStart();
      }}
      onPointerUp={() => {
        const held = pressedAt.current ? Date.now() - pressedAt.current : 0;
        pressedAt.current = 0;
        if (held >= HOLD_MS) onStop();
      }}
      onClick={() => {
        if (fromPointer.current) {
          fromPointer.current = false;
          return;
        }
        (recording ? onStop : onStart)();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="dock-orb-body">
        <SignalOrb decorative size="100%" state={phase} levelRef={phase === "listening" ? levelRef : undefined} />
      </span>
      <span className="dock-orb-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          {recording ? (
            <rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" />
          ) : (
            <path
              fill="currentColor"
              d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"
            />
          )}
        </svg>
      </span>
    </button>
  );
}

