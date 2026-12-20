import { useRef } from "react";
import LatticeLoader, { type LatticePatternName, type LatticeStatus } from "../vendor/reactbits/LatticeLoader";

interface Props {
  /** What is happening right now, in plain words. Announced to screen readers by the loader (it carries role="status"). */
  label: string;
  status?: LatticeStatus;
  pattern?: LatticePatternName;
  /** Inline size for use inside buttons and single lines of text. No timer. */
  compact?: boolean;
  /** Stage size: a 4x4 lattice for a whole panel that is waiting. */
  large?: boolean;
  /** Show the real elapsed time next to the label. Defaults to on, except when compact. */
  timer?: boolean;
  /** Text once status is "done" / "error". Defaults to `label`, so a caller can simply swap the label. */
  doneLabel?: string;
  errorLabel?: string;
  className?: string;
}

const SIGNAL = "#38bdf8";
const SAID = "#8ec5a4";
const DANGER = "#ff7a66";

/** The one loading indicator for the app: generation, thinking, transcribing, reading a reference. */
export function Thinking({ label, status = "working", pattern, compact = false, large = false, timer, doneLabel, errorLabel, className }: Props) {
  // The timer counts from the moment this loader started working. A loader that mounts already
  // finished or failed has measured nothing, so it shows no time.
  const worked = useRef(false);
  if (status === "working") worked.current = true;
  const size = compact ? { cellSize: 4, gap: 2, fontSize: 13 } : large ? { cellSize: 11, gap: 5, fontSize: 16 } : { cellSize: 6, gap: 3, fontSize: 15 };
  return (
    <LatticeLoader
      className={["thinking", compact ? "thinking-compact" : large ? "thinking-large" : "", className].filter(Boolean).join(" ")}
      label={label}
      doneLabel={doneLabel ?? label}
      errorLabel={errorLabel ?? label}
      status={status}
      pattern={pattern ?? (large ? "sweep" : compact ? "orbit" : "ripple")}
      grid={large ? 4 : 3}
      shape={large ? "square" : "round"}
      color={SIGNAL}
      doneColor={SAID}
      errorColor={DANGER}
      idleOpacity={0.2}
      glow={!compact}
      showTimer={(timer ?? !compact) && worked.current}
      style={compact ? { verticalAlign: "middle" } : undefined}
      {...size}
    />
  );
}

