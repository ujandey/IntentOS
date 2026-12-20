import { nextRandom } from "./sim";

export function shuttleHitSamples(sampleRate = 44_100, seed = 7): Float32Array {
  const n = Math.round(sampleRate * 0.16);
  const out = new Float32Array(n);
  let rng = seed >>> 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const [r, next] = nextRandom(rng);
    rng = next;
    const noise = r * 2 - 1;
    lp += 0.35 * (noise - lp);
    const crack = (noise - lp) * Math.exp(-t * 95);
    const body = Math.sin(2 * Math.PI * (460 - 1000 * t) * t) * Math.exp(-t * 40);
    const attack = Math.min(1, i / (sampleRate * 0.0015));
    out[i] = attack * (0.55 * crack + 0.45 * body) * 0.85;
  }
  return out;
}

export function encodeWav16(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const ascii = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), true);
  return new Uint8Array(buf);
}

export function shuttleHitWav(sampleRate = 44_100, seed = 7): Uint8Array {
  return encodeWav16(shuttleHitSamples(sampleRate, seed), sampleRate);
}
