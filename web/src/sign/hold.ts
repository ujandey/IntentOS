/**
 * Hold-to-commit. A sign is typed once it has been the top prediction, above MIN_CONFIDENCE,
 * for HOLD_MS. Brief flickers (up to GRACE_FRAMES frames of something else) do not reset the
 * hold, which plays the role of the upstream script's 3-frame debounce. After a commit the same
 * sign must be released (hand lowered or another sign shown) before it can be typed again, so a
 * held letter does not repeat; to type a double letter, drop the hand for a moment.
 */
export const HOLD_MS = 800;
export const MIN_CONFIDENCE = 0.6;
const GRACE_FRAMES = 3;

export interface HoldState {
  label: string | null;
  since: number;
  misses: number;
  /** The last committed sign, until it is released. */
  latched: string | null;
}

export const initialHold = (): HoldState => ({ label: null, since: 0, misses: 0, latched: null });

export interface HoldStep {
  state: HoldState;
  /** 0..1 progress of the sign being held, 0 when nothing is held. */
  progress: number;
  /** Set on the one frame where a sign is typed. */
  commit: string | null;
}

export function stepHold(s: HoldState, seen: string | null, confidence: number, now: number): HoldStep {
  const label = seen && confidence >= MIN_CONFIDENCE ? seen : null;
  let next: HoldState = { ...s };
  if (label !== s.label) {
    next.misses = s.misses + 1;
    if (s.label === null || next.misses >= GRACE_FRAMES) {
      next = { label, since: now, misses: 0, latched: s.latched === label ? s.latched : null };
    }
  } else {
    next.misses = 0;
  }
  if (next.label === null || next.label === next.latched) return { state: next, progress: 0, commit: null };
  const progress = Math.min(1, (now - next.since) / HOLD_MS);
  if (progress < 1) return { state: next, progress, commit: null };
  return { state: { ...next, latched: next.label }, progress: 1, commit: next.label };
}
