"""Webcam demo: OpenCV + MediaPipe Hands + the ISL model. Press Q to quit.

    pip install -r requirements.txt
    python opencv_demo.py

Hold a letter (A-Z) or number (1-9) sign steady for about 0.8 s to type it. Space adds a space,
Backspace deletes, C clears. Video never leaves this computer.
"""
from __future__ import annotations

import time

import cv2
import mediapipe as mp

from isl_model import IslModel, landmark_features

HOLD_SECONDS = 0.8
MIN_CONFIDENCE = 0.6


def main() -> None:
    model = IslModel()
    hands = mp.solutions.hands.Hands(max_num_hands=2, min_detection_confidence=0.5, min_tracking_confidence=0.5)
    draw = mp.solutions.drawing_utils
    cam = cv2.VideoCapture(0)
    cam.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cam.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
    if not cam.isOpened():
        raise SystemExit("No camera found.")

    text, held, since, typed = "", None, 0.0, False
    while True:
        ok, frame = cam.read()
        if not ok:
            break
        h, w = frame.shape[:2]
        result = hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))  # raw, unmirrored frame, as upstream

        best = None
        for hand in result.multi_hand_landmarks or []:
            draw.draw_landmarks(frame, hand, mp.solutions.hands.HAND_CONNECTIONS)
            label, conf = model.classify(landmark_features(hand.landmark, w, h))
            if best is None or conf > best[1]:
                best = (label, conf)

        now = time.monotonic()
        if best and best[1] >= MIN_CONFIDENCE:
            if best[0] != held:
                held, since, typed = best[0], now, False
            elif not typed and now - since >= HOLD_SECONDS:
                text += held
                typed = True
        else:
            held, typed = None, False

        view = cv2.flip(frame, 1)  # mirror only what is shown
        if best:
            progress = 0.0 if typed or held is None else min(1.0, (now - since) / HOLD_SECONDS)
            cv2.putText(view, f"{best[0]}  {best[1] * 100:.0f}%", (20, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.6, (255, 220, 60), 3)
            cv2.rectangle(view, (20, 80), (20 + int(220 * progress), 92), (255, 220, 60), -1)
        cv2.rectangle(view, (0, h - 50), (w, h), (20, 14, 8), -1)
        cv2.putText(view, text[-32:] or "Hold a sign to type", (16, h - 16), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)
        cv2.imshow("IntentOS - Sign to type (ISL)", view)

        key = cv2.waitKey(1) & 0xFF
        if key in (ord("q"), 27):
            break
        if key == ord(" "):
            text += " "
        elif key in (8, 127):
            text = text[:-1]
        elif key == ord("c"):
            text = ""

    cam.release()
    cv2.destroyAllWindows()
    print(text)


if __name__ == "__main__":
    main()
