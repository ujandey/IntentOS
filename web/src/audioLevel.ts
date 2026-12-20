/**
 * Live loudness (0..1) of an audio stream (the mic, or a playing <audio> via captureStream), written into a ref about 30 times
 * a second. Drives the voice orb from the real signal instead of a synthetic one.
 * Returns a stop function. If Web Audio is unavailable the level simply stays at 0.
 */
export function meterLevel(source: MediaStream, out: { current: number }): () => void {
  if (!source.getAudioTracks().length) return () => {};
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return () => {};
  let ctx: AudioContext;
  try {
    ctx = new Ctx();
  } catch {
    return () => {};
  }
  let raf = 0;
  let last = 0;
  try {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    // Analysis only: nothing is routed to the speakers, so playback is never affected.
    ctx.createMediaStreamSource(source).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 33) return;
      last = now;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i]! - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      // Speech RMS sits around 0.02-0.2; map that range onto 0..1 with a soft knee.
      const level = Math.min(1, Math.max(0, (rms - 0.01) * 5));
      out.current += (level - out.current) * 0.5;
    };
    void ctx.resume().catch(() => {});
    raf = requestAnimationFrame(tick);
  } catch {
    void ctx.close().catch(() => {});
    return () => {};
  }
  return () => {
    cancelAnimationFrame(raf);
    out.current = 0;
    void ctx.close().catch(() => {});
  };
}

