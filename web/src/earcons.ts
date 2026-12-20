export type Earcon = "start" | "stop" | "done" | "error";

const TONES: Record<Earcon, [number, number][]> = {
  start: [[660, 0], [880, 0.09]],
  stop: [[880, 0], [660, 0.09]],
  done: [[784, 0], [1046, 0.12]],
  error: [[330, 0], [262, 0.14]],
};

let ctx: AudioContext | null = null;

/** Short (<0.3 s) cues so people who cannot see the screen know the mic opened, closed or finished. */
export function earcon(kind: Earcon): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    for (const [freq, at] of TONES[kind]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.08);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + 0.09);
    }
  } catch {
    /* Audio is optional; the live region still announces the state. */
  }
}

