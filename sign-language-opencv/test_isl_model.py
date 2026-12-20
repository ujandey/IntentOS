"""Checks the NumPy model against reference outputs from the original Keras model.

    python test_isl_model.py
"""
import json
from pathlib import Path

import numpy as np

from isl_model import ROOT, IslModel

cases = json.loads((ROOT / "web" / "src" / "sign" / "reference.fixture.json").read_text())["cases"]
model = IslModel()
worst = 0.0
for case in cases:
    got = model.predict(np.array(case["input"], dtype=np.float32))
    want = np.array(case["probs"], dtype=np.float64)
    assert int(got.argmax()) == int(want.argmax()), "top class differs from Keras"
    worst = max(worst, float(np.abs(got - want).max()))
assert worst < 0.06, f"probabilities drift too far from Keras: {worst}"
print(f"{len(cases)} cases match Keras top-1; largest probability difference {worst:.4f}")
