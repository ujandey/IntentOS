import type { HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { createClassifier, topSign, type Classifier, type Manifest, type SignSet } from "./classifier";
import { landmarkFeatures } from "./features";

/**
 * Everything here runs in the browser. The video frames go to MediaPipe's WASM hand tracker
 * and to the ported classifier; no frame or landmark leaves the device. The only network use is
 * downloading the tracker runtime, its model, and our classifier weights.
 */
const MP_VERSION = "1.5.0"; // keep in step with @mediapipe/tasks-vision in package.json
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const WEIGHTS = `${import.meta.env.BASE_URL}sign/isl-mlp`;

export interface Hand {
  landmarks: NormalizedLandmark[];
  label: string;
  confidence: number;
}

export interface SignEngine {
  /** Hands in the frame, each with its best sign. Sorted most confident first. */
  read(video: HTMLVideoElement, now: number, set: SignSet): Hand[];
  connections: { start: number; end: number }[];
}

async function loadClassifier(): Promise<Classifier> {
  const [manifest, weights] = await Promise.all([
    fetch(`${WEIGHTS}.json`).then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error(`sign model manifest: HTTP ${r.status}`)))),
    fetch(`${WEIGHTS}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`sign model weights: HTTP ${r.status}`)))),
  ]);
  return createClassifier(manifest, weights);
}

async function loadLandmarker(): Promise<{ landmarker: HandLandmarker; connections: { start: number; end: number }[] }> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
  // Same thresholds as the upstream live script (min detection / tracking confidence 0.5, up to two hands).
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: HAND_MODEL, delegate },
    runningMode: "VIDEO" as const,
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  let landmarker: HandLandmarker;
  try {
    landmarker = await vision.HandLandmarker.createFromOptions(fileset, options("GPU"));
  } catch {
    landmarker = await vision.HandLandmarker.createFromOptions(fileset, options("CPU"));
  }
  return { landmarker, connections: vision.HandLandmarker.HAND_CONNECTIONS };
}

let pending: Promise<SignEngine> | null = null;

/** Loads once per page and is kept, so reopening the panel is instant. A failed load can be retried. */
export function loadSignEngine(): Promise<SignEngine> {
  pending ??= Promise.all([loadLandmarker(), loadClassifier()]).then(([{ landmarker, connections }, classifier]): SignEngine => {
    let lastTs = 0;
    return {
      connections,
      read(video, now, set) {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) return [];
        const ts = Math.max(now, lastTs + 1); // MediaPipe needs strictly increasing timestamps
        lastTs = ts;
        const result = landmarker.detectForVideo(video, ts);
        return result.landmarks
          .map((landmarks) => {
            const { label, p } = topSign(classifier.labels, classifier.predict(landmarkFeatures(landmarks, width, height)), set);
            return { landmarks, label, confidence: p };
          })
          .sort((a, b) => b.confidence - a.confidence);
      },
    };
  });
  pending.catch(() => {
    pending = null;
  });
  return pending;
}
