/**
 * Landmark features for the ISL classifier, ported line for line from
 * irfansipai/isl-sign-recognition (isl_detection.py: calc_landmark_list + pre_process_landmark).
 *
 * 1. Each of the 21 MediaPipe hand landmarks (normalised 0..1) becomes an integer pixel
 *    coordinate: min(int(x * width), width - 1). Python int() truncates toward zero.
 * 2. Every point is made relative to the wrist (landmark 0).
 * 3. The 21 [x, y] pairs are flattened to [x0, y0, x1, y1, ...] (42 values; z is not used).
 * 4. Everything is divided by the largest absolute value (1 when that is 0).
 *
 * The upstream live script feeds the raw, unmirrored camera frame, so the caller must pass
 * landmarks from the unmirrored video and that video's intrinsic width and height.
 */
export interface Point {
  x: number;
  y: number;
}

export const FEATURE_COUNT = 42;

export function landmarkFeatures(landmarks: readonly Point[], width: number, height: number): Float32Array {
  if (landmarks.length !== 21) throw new Error(`Expected 21 hand landmarks, got ${landmarks.length}`);
  const out = new Float32Array(FEATURE_COUNT);
  const px = (v: number, size: number) => Math.min(Math.trunc(v * size), size - 1);
  const baseX = px(landmarks[0]!.x, width);
  const baseY = px(landmarks[0]!.y, height);
  let max = 0;
  const rel: number[] = new Array(FEATURE_COUNT);
  for (let i = 0; i < 21; i++) {
    const x = px(landmarks[i]!.x, width) - baseX;
    const y = px(landmarks[i]!.y, height) - baseY;
    rel[i * 2] = x;
    rel[i * 2 + 1] = y;
    max = Math.max(max, Math.abs(x), Math.abs(y));
  }
  if (max === 0) max = 1;
  for (let i = 0; i < FEATURE_COUNT; i++) out[i] = rel[i]! / max;
  return out;
}
