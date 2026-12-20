/**
 * Hold-to-commit. A sign is typed once it has been the top prediction, above MIN_CONFIDENCE,
 * for HOLD_MS in total. Gaps shorter than GRACE_MS (a dropped hand frame, a one-frame misread,
 * a confidence dip) pause the hold instead of resetting it; this plays the role of the upstream
 * script's 3-frame debounce, but in time rather than frames so it behaves the same at any frame rate.
 * After a commit the same sign must be released (not seen for GRACE_MS) before it can be typed
 * again, so a held letter does not repeat; to type a double letter, drop the hand for a moment.
 */
export const HOLD_MS = 800;
export const MIN_CONFIDENCE = 0.6;
export const GRACE_MS = 400;
/** Longest frame gap counted toward a hold, so a stalled tab cannot complete one by itself. */
const MAX_STEP_MS = 100;

export interface HoldState {
  label: string | null;
  held: number;
  lastSeen: number;
  lastNow: number;
  /** The last committed sign, until it is released. */
  latched: string | null;
}

export const initialHold = (): HoldState => ({ label: null, held: 0, lastSeen: 0, lastNow: 0, latched: null });

export interface HoldStep {
  state: HoldState;
  /** 0..1 progress of the sign being held, 0 when nothing is held. */
  progress: number;
  /** Set on the one frame where a sign is typed. */
  commit: string | null;
}

export function stepHold(s: HoldState, seen: string | null, confidence: number, now: number): HoldStep {
  const label = seen && confidence >= MIN_CONFIDENCE ? seen : null;
  const lapsed = s.label !== null && now - s.lastSeen > GRACE_MS;
  // A candidate seen on a single frame gives way at once, so one stray frame cannot block the real sign.
  const weak = s.held === 0;
  let next: HoldState;
  if (label !== null && label === s.label) {
    next = { ...s, held: s.held + Math.min(now - s.lastNow, MAX_STEP_MS), lastSeen: now };
  } else if (label !== null && (s.label === null || lapsed || weak)) {
    next = { label, held: 0, lastSeen: now, lastNow: now, latched: s.latched === label && !lapsed ? s.latched : null };
  } else if (lapsed) {
    next = initialHold();
  } else {
    next = s; // within the grace period: pause
  }
  next = { ...next, lastNow: now };
  if (next.label === null || next.label === next.latched) return { state: next, progress: 0, commit: null };
  const progress = Math.min(1, next.held / HOLD_MS);
  if (progress < 1) return { state: next, progress, commit: null };
  return { state: { ...next, latched: next.label }, progress: 1, commit: next.label };
}
