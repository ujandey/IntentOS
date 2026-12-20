"""The ISL fingerspelling model used by IntentOS "Sign to type", in plain NumPy.

Same weights and same preprocessing as the browser version (web/src/sign/classifier.ts and
features.ts). The weights are the model.h5 from https://github.com/irfansipai/isl-sign-recognition
(GPL-3.0), re-encoded as int8 in web/public/sign/isl-mlp.bin.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
WEIGHTS = ROOT / "web" / "public" / "sign" / "isl-mlp.bin"
MANIFEST = ROOT / "web" / "public" / "sign" / "isl-mlp.json"


class IslModel:
    """Dense 42 -> 1024 -> 632 -> 328 -> 152 (ReLU) -> 35 (softmax). Classes: 1-9, then A-Z."""

    def __init__(self, weights: Path = WEIGHTS, manifest: Path = MANIFEST) -> None:
        meta = json.loads(manifest.read_text())
        raw = weights.read_bytes()
        if len(raw) != meta["floatBytes"] + meta["int8Bytes"]:
            raise ValueError("weights file does not match its manifest")
        self.labels: list[str] = meta["labels"]
        self.layers = []
        f, k = 0, meta["floatBytes"]
        # Layout: for each layer [scale f32[out], bias f32[out]], then every kernel as int8 [in][out].
        for layer in meta["layers"]:
            n = layer["out"]
            scale = np.frombuffer(raw, dtype="<f4", count=n, offset=f)
            bias = np.frombuffer(raw, dtype="<f4", count=n, offset=f + n * 4)
            f += n * 8
            self.layers.append([layer["in"], n, layer["activation"] == "relu", scale, bias, None])
        for layer in self.layers:
            size = layer[0] * layer[1]
            layer[5] = np.frombuffer(raw, dtype=np.int8, count=size, offset=k).reshape(layer[0], layer[1])
            k += size

    def predict(self, features: np.ndarray) -> np.ndarray:
        """Class probabilities for one 42-value feature vector."""
        h = np.asarray(features, dtype=np.float64)
        for _, _, relu, scale, bias, kernel in self.layers:
            h = (h @ kernel.astype(np.float64)) * scale + bias
            if relu:
                h = np.maximum(h, 0.0)
        e = np.exp(h - h.max())
        return e / e.sum()

    def classify(self, features: np.ndarray) -> tuple[str, float]:
        p = self.predict(features)
        i = int(p.argmax())
        return self.labels[i], float(p[i])


def landmark_features(landmarks, width: int, height: int) -> np.ndarray:
    """21 MediaPipe hand landmarks (x, y in 0..1) -> the 42 values the model expects.

    Pixel coordinates, relative to the wrist, flattened x0,y0,x1,y1..., divided by the largest
    absolute value. Use landmarks from the raw, unmirrored frame.
    """
    pts = [(min(int(p.x * width), width - 1), min(int(p.y * height), height - 1)) for p in landmarks]
    bx, by = pts[0]
    rel = np.array([v for x, y in pts for v in (x - bx, y - by)], dtype=np.float32)
    top = float(np.abs(rel).max()) or 1.0
    return rel / top
