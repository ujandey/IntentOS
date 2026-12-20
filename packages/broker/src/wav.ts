export interface PcmSpec {
  sampleRate: number;
  samples: Float32Array;
}

export interface ParsedWav {
  audioFormat: number;
  channels: number;
  sampleRate: number;
  byteRate: number;
  blockAlign: number;
  bitsPerSample: number;
  dataBytes: number;
  frames: number;
  durationSec: number;
  peak: number;
}

export function encodeWav16(pcm: PcmSpec): Uint8Array {
  const dataBytes = pcm.samples.length * 2;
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
  v.setUint32(24, pcm.sampleRate, true);
  v.setUint32(28, pcm.sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < pcm.samples.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm.samples[i]!));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return new Uint8Array(buf);
}

export class WavParseError extends Error {}

export function parseWav(bytes: Uint8Array): ParsedWav {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (bytes.byteLength < 44) throw new WavParseError("file shorter than a WAV header");
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new WavParseError("missing RIFF/WAVE signature");
  if (v.getUint32(4, true) !== bytes.byteLength - 8) throw new WavParseError("RIFF size does not match file length");
  let offset = 12;
  let fmt: Omit<ParsedWav, "dataBytes" | "frames" | "durationSec" | "peak"> | null = null;
  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset);
    const size = v.getUint32(offset + 4, true);
    const body = offset + 8;
    if (body + size > bytes.byteLength) throw new WavParseError(`chunk ${id} overruns the file`);
    if (id === "fmt ") {
      fmt = {
        audioFormat: v.getUint16(body, true),
        channels: v.getUint16(body + 2, true),
        sampleRate: v.getUint32(body + 4, true),
        byteRate: v.getUint32(body + 8, true),
        blockAlign: v.getUint16(body + 12, true),
        bitsPerSample: v.getUint16(body + 14, true),
      };
      if (fmt.audioFormat !== 1) throw new WavParseError("only PCM is supported");
      if (fmt.byteRate !== fmt.sampleRate * fmt.blockAlign) throw new WavParseError("byte rate inconsistent with block align");
      if (fmt.blockAlign !== (fmt.channels * fmt.bitsPerSample) / 8) throw new WavParseError("block align inconsistent with channels and bit depth");
    } else if (id === "data") {
      if (!fmt) throw new WavParseError("data chunk before fmt chunk");
      if (size % fmt.blockAlign !== 0) throw new WavParseError("data size is not a whole number of frames");
      let peak = 0;
      if (fmt.bitsPerSample === 16) for (let i = 0; i < size; i += 2) peak = Math.max(peak, Math.abs(v.getInt16(body + i, true)) / 32768);
      const frames = size / fmt.blockAlign;
      return { ...fmt, dataBytes: size, frames, durationSec: frames / fmt.sampleRate, peak };
    }
    offset = body + size + (size % 2);
  }
  throw new WavParseError("no data chunk");
}

function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SfxKind = "shuttle_hit" | "whistle";

export function synthSfx(kind: SfxKind, sampleRate = 44_100, seed = 7): PcmSpec {
  if (kind === "shuttle_hit") {
    const n = Math.round(sampleRate * 0.18);
    const out = new Float32Array(n);
    const rand = prng(seed);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const noise = rand() * 2 - 1;
      lp += 0.35 * (noise - lp);
      const crack = (noise - lp) * Math.exp(-t * 90);
      const body = Math.sin(2 * Math.PI * (420 - 900 * t) * t) * Math.exp(-t * 38);
      const attack = Math.min(1, i / (sampleRate * 0.0015));
      out[i] = attack * (0.55 * crack + 0.45 * body) * 0.9;
    }
    return { sampleRate, samples: out };
  }
  const n = Math.round(sampleRate * 0.65);
  const out = new Float32Array(n);
  let phase = 0;
  const rand = prng(seed + 1);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const trill = 1 + 0.035 * Math.sign(Math.sin(2 * Math.PI * 28 * t));
    phase += (2 * Math.PI * 2850 * trill) / sampleRate;
    const env = Math.min(1, t / 0.02) * Math.min(1, (0.65 - t) / 0.08);
    const breath = (rand() * 2 - 1) * 0.06;
    out[i] = env * (0.6 * Math.sin(phase) + 0.15 * Math.sin(2 * phase) + breath) * 0.8;
  }
  return { sampleRate, samples: out };
}

