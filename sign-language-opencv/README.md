# Sign language (OpenCV + MediaPipe)

IntentOS "Sign to type" lets a person who cannot speak fingerspell a request in **Indian Sign Language** to the camera. Letters A–Z and numbers 1–9 are recognised; a sign held steady for about 0.8 s is typed.

## How it works

1. **Camera frame** (OpenCV here, `getUserMedia` in the browser).
2. **Hand landmarks:** MediaPipe Hands finds 21 points per hand.
3. **Features:** the points become pixel coordinates relative to the wrist, flattened to 42 numbers and scaled to −1..1.
4. **Classifier:** a small dense network (42 → 1024 → 632 → 328 → 152 → 35, softmax) gives a letter or number and a confidence.
5. **Hold to type:** the same sign at 60% confidence or more for 0.8 s is appended to the text.

Nothing is uploaded: the model runs on the device.

## What is in this folder

| File | What |
|---|---|
| `opencv_demo.py` | Desktop webcam demo with OpenCV and MediaPipe |
| `isl_model.py` | The model and the feature step in plain NumPy |
| `test_isl_model.py` | Checks the NumPy model against outputs of the original Keras model |
| `requirements.txt` | Python packages |

```sh
cd sign-language-opencv
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python test_isl_model.py     # 12 cases match Keras
python opencv_demo.py        # Q quits, Space adds a space, Backspace deletes, C clears
```

## Where the rest lives

| Path | What |
|---|---|
| `web/src/sign/` | The browser version used on the live site: camera panel, hand tracking, classifier, hold-to-type, tests |
| `web/public/sign/isl-mlp.bin`, `isl-mlp.json` | Model weights (int8) and their manifest, shared by both versions |
| `web/scripts/sign/` | Scripts that export the weights from the original model |

Try it live: open https://intentos.piyushnitagartala.workers.dev and press the hand button next to the mic.

## Status

- The NumPy model is tested against the original Keras outputs (`test_isl_model.py`).
- The browser version passes its unit tests and a camera check in Chrome.
- `opencv_demo.py` has not been run with a real camera yet, and recognition accuracy with a real signer has not been measured.
- The model sees one hand at a time, so two-handed ISL letters may read poorly.

## Credit and licence

Model and preprocessing come from [irfansipai/isl-sign-recognition](https://github.com/irfansipai/isl-sign-recognition) (GPL-3.0). The weights file and code derived from it keep that licence. Hand tracking is Google MediaPipe (Apache-2.0).
