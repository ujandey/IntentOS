/**
 * Inference for the upstream Keras model (model.h5 from irfansipai/isl-sign-recognition):
 * Dense 42 -> 1024 -> 632 -> 328 -> 152 (ReLU, Dropout off at inference) -> 35 softmax.
 * Weights are exported to web/public/sign/isl-mlp.bin as int8 with one float32 scale per output
 * unit; biases stay float32. Layout: for each layer [scale f32[out], bias f32[out]], then every
 * kernel as int8 [in][out] row-major (Keras order). Class order is LabelEncoder order: 1-9, A-Z.
 */
export interface Manifest {
  labels: string[];
  layers: { in: number; out: number; activation: "relu" | "softmax" }[];
  floatBytes: number;
  int8Bytes: number;
}

interface Layer {
  in: number;
  out: number;
  relu: boolean;
  scale: Float32Array;
  bias: Float32Array;
  kernel: Int8Array;
}

export interface Classifier {
  labels: readonly string[];
  /** Class probabilities for one 42-value feature vector. */
  predict(features: Float32Array): Float32Array;
}

export function createClassifier(manifest: Manifest, buffer: ArrayBuffer): Classifier {
  if (buffer.byteLength !== manifest.floatBytes + manifest.int8Bytes) {
    throw new Error(`Sign model weights are ${buffer.byteLength} bytes; expected ${manifest.floatBytes + manifest.int8Bytes}`);
  }
  let f = 0;
  let k = manifest.floatBytes;
  const layers: Layer[] = manifest.layers.map((l) => {
    const scale = new Float32Array(buffer, f, l.out);
    const bias = new Float32Array(buffer, f + l.out * 4, l.out);
    f += l.out * 8;
    return { in: l.in, out: l.out, relu: l.activation === "relu", scale, bias, kernel: new Int8Array(0) };
  });
  for (const l of layers) {
    l.kernel = new Int8Array(buffer, k, l.in * l.out);
    k += l.in * l.out;
  }
  const last = layers[layers.length - 1]!;
  if (layers[0]!.in !== 42 || last.out !== manifest.labels.length) throw new Error("Sign model shape does not match its labels");

  return {
    labels: manifest.labels,
    predict(features) {
      let h = Float64Array.from(features);
      for (const l of layers) {
        const acc = new Float64Array(l.out);
        for (let i = 0; i < l.in; i++) {
          const v = h[i];
          if (v === 0) continue;
          const row = i * l.out;
          for (let j = 0; j < l.out; j++) acc[j] += v * l.kernel[row + j];
        }
        for (let j = 0; j < l.out; j++) {
          const z = acc[j] * l.scale[j] + l.bias[j];
          acc[j] = l.relu && z < 0 ? 0 : z;
        }
        h = acc;
      }
      let max = -Infinity;
      for (const v of h) max = Math.max(max, v);
      let sum = 0;
      const out = new Float32Array(h.length);
      for (let j = 0; j < h.length; j++) sum += out[j] = Math.exp(h[j] - max);
      for (let j = 0; j < h.length; j++) out[j] /= sum;
      return out;
    },
  };
}

export type SignSet = "letters" | "numbers" | "both";

const isDigit = (label: string) => label >= "0" && label <= "9";

/** Best class among the allowed set. The probability is the model's own, not renormalised. */
export function topSign(labels: readonly string[], probs: Float32Array, set: SignSet): { label: string; p: number } {
  let best = -1;
  for (let i = 0; i < probs.length; i++) {
    const digit = isDigit(labels[i]!);
    if ((set === "letters" && digit) || (set === "numbers" && !digit)) continue;
    if (best < 0 || probs[i] > probs[best]) best = i;
  }
  return { label: labels[best]!, p: probs[best] };
}
