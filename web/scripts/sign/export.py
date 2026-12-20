# Reproduces web/public/sign/isl-mlp.* and web/src/sign/reference.fixture.json from a clone of
# github.com/irfansipai/isl-sign-recognition (commit 34fa440). Needs: h5py numpy keras>=3 scipy jax (KERAS_BACKEND=numpy).
# Run with python -I from outside the clone, e.g.:
#   python -I web/scripts/sign/export.py CLONE/model.h5 CLONE/keypoint.csv web/public/sign web/src/sign/reference.fixture.json
#   python -I web/scripts/sign/features_ref.py web/src/sign/reference.fixture.json
"""Export model.h5 Dense weights to a compact int8 (per-output-channel) binary + manifest,
compare quantised forward pass with Keras, and write reference fixtures."""
import os, sys, json, csv
os.environ["KERAS_BACKEND"] = "numpy"
import numpy as np, keras
h5, csvp, outdir, fixture = sys.argv[1:5]
model = keras.models.load_model(h5, compile=False)
labels = [str(i) for i in range(1, 10)] + [chr(65 + i) for i in range(26)]
dense = [l for l in model.layers if l.__class__.__name__ == "Dense"]
Ws = [np.asarray(l.kernel, np.float32) for l in dense]
bs = [np.asarray(l.bias, np.float32) for l in dense]
acts = [l.activation.__name__ for l in dense]

def quant(W):
    s = np.abs(W).max(0) / 127.0
    s[s == 0] = 1
    return np.clip(np.round(W / s), -127, 127).astype(np.int8), s.astype(np.float32)

Q = [quant(W) for W in Ws]
def fwd(X, mode):
    h = X.astype(np.float32)
    for i, (W, b) in enumerate(zip(Ws, bs)):
        if mode == "int8": W = Q[i][0].astype(np.float32) * Q[i][1]
        elif mode == "f16": W = W.astype(np.float16).astype(np.float32)
        h = h @ W + b
        if acts[i] == "relu": h = np.maximum(h, 0)
    e = np.exp(h - h.max(1, keepdims=True)); return e / e.sum(1, keepdims=True)

rows = list(csv.reader(open(csvp)))
X = np.array([[float(v) for v in r[1:]] for r in rows], np.float32)
rng = np.random.default_rng(0)
noisy = X[rng.choice(len(X), 3000)] + rng.normal(0, 0.08, (3000, 42)).astype(np.float32)
noisy[:, :2] = 0
rand = rng.uniform(-1, 1, (3000, 42)).astype(np.float32); rand[:, :2] = 0
for name, D in [("csv", X), ("noisy", noisy), ("random", rand)]:
    K = np.asarray(model(D, training=False))
    for mode in ("f32", "f16", "int8"):
        P = fwd(D, mode)
        print(name, mode, "top1 agree", (P.argmax(1) == K.argmax(1)).mean(), "max|dp|", float(np.abs(P - K).max()))

# binary: per layer [scale f32[out], bias f32[out]] ... then kernels int8 (in x out, row-major)
floats, ints, layers, off = [], [], [], 0
for (q, s), b in zip(Q, bs):
    floats += [s, b]
for i, ((q, s), b) in enumerate(zip(Q, bs)):
    layers.append({"in": int(q.shape[0]), "out": int(q.shape[1]), "activation": acts[i]})
fblob = np.concatenate(floats).astype("<f4").tobytes()
iblob = b"".join(q.tobytes(order="C") for q, _ in Q)
os.makedirs(outdir, exist_ok=True)
open(os.path.join(outdir, "isl-mlp.bin"), "wb").write(fblob + iblob)
json.dump({"source": "irfansipai/isl-sign-recognition model.h5 (Keras 2.11)", "quantisation": "int8 per output unit, symmetric",
           "labels": labels, "layers": layers, "floatBytes": len(fblob), "int8Bytes": len(iblob)},
          open(os.path.join(outdir, "isl-mlp.json"), "w"), indent=1)

# fixtures: 12 vectors (4 csv rows per class + 6 noisy + 2 random) with Keras reference probs
pick = list(rng.choice(np.where(np.array([r[0] for r in rows]) == c)[0], 2) for c in "ABC")
idx = [int(i) for p in pick for i in p]
F = np.concatenate([X[idx], noisy[:4], rand[:2]])
K = np.asarray(model(F, training=False))
json.dump({"note": "Reference outputs from Keras 3 (numpy backend) loading the upstream model.h5 in float32",
           "cases": [{"input": [round(float(v), 7) for v in f], "top": labels[int(k.argmax())],
                      "probs": [float(v) for v in k]} for f, k in zip(F, K)]},
          open(fixture, "w"))
print("bin bytes", len(fblob) + len(iblob))
