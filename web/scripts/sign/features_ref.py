# Reproduces web/public/sign/isl-mlp.* and web/src/sign/reference.fixture.json from a clone of
# github.com/irfansipai/isl-sign-recognition (commit 34fa440). Needs: h5py numpy keras>=3 scipy jax (KERAS_BACKEND=numpy).
# Run with python -I from outside the clone, e.g.:
#   python -I web/scripts/sign/export.py CLONE/model.h5 CLONE/keypoint.csv web/public/sign web/src/sign/reference.fixture.json
#   python -I web/scripts/sign/features_ref.py web/src/sign/reference.fixture.json
# Verbatim copies of calc_landmark_list / pre_process_landmark from upstream isl_detection.py
import copy, itertools, json, sys, random
def calc_landmark_list(w, h, landmarks):
    out = []
    for lm in landmarks:
        out.append([min(int(lm[0] * w), w - 1), min(int(lm[1] * h), h - 1)])
    return out
def pre_process_landmark(landmark_list):
    temp_landmark_list = copy.deepcopy(landmark_list)
    base_x, base_y = 0, 0
    for index, landmark_point in enumerate(temp_landmark_list):
        if index == 0:
            base_x, base_y = landmark_point[0], landmark_point[1]
        temp_landmark_list[index][0] = temp_landmark_list[index][0] - base_x
        temp_landmark_list[index][1] = temp_landmark_list[index][1] - base_y
    temp_landmark_list = list(itertools.chain.from_iterable(temp_landmark_list))
    max_value = max(list(map(abs, temp_landmark_list))) if max(list(map(abs, temp_landmark_list))) != 0 else 1
    return [n / max_value for n in temp_landmark_list]
random.seed(7)
cases = []
for w, h in [(640, 480), (1280, 720), (480, 640)]:
    for _ in range(3):
        cx, cy = random.uniform(0.2, 0.8), random.uniform(0.2, 0.8)
        lms = [[cx + random.uniform(-0.25, 0.25), cy + random.uniform(-0.3, 0.3)] for _ in range(21)]
        cases.append({"width": w, "height": h, "landmarks": lms, "features": pre_process_landmark(calc_landmark_list(w, h, lms))})
cases.append({"width": 640, "height": 480, "landmarks": [[0.5, 0.5]] * 21, "features": pre_process_landmark(calc_landmark_list(640, 480, [[0.5, 0.5]] * 21))})
fx = json.load(open(sys.argv[1])); fx["features"] = cases
json.dump(fx, open(sys.argv[1], "w"))
