// Run with `npm --prefix web test`. Reference outputs come from the upstream model.h5 loaded in
// Keras and from verbatim copies of the upstream Python preprocessing (see reference.fixture.json).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClassifier, topSign, type Manifest } from "./classifier.ts";
import { landmarkFeatures } from "./features.ts";
import { GRACE_MS, HOLD_MS, initialHold, stepHold, type HoldState } from "./hold.ts";

const here = new URL(".", import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, here));
const fixture = JSON.parse(read("./reference.fixture.json").toString()) as {
  cases: { input: number[]; top: string; probs: number[] }[];
  features: { width: number; height: number; landmarks: [number, number][]; features: number[] }[];
};
const manifest = JSON.parse(read("../../public/sign/isl-mlp.json").toString()) as Manifest;
const bin = read("../../public/sign/isl-mlp.bin");
const classifier = createClassifier(manifest, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);

test("preprocessing matches the upstream Python exactly", () => {
  for (const c of fixture.features) {
    const got = landmarkFeatures(c.landmarks.map(([x, y]) => ({ x, y })), c.width, c.height);
    assert.equal(got.length, 42);
    c.features.forEach((v, i) => assert.equal(got[i], Math.fround(v), `feature ${i} at ${c.width}x${c.height}`));
  }
});

test("int8 classifier agrees with Keras on the reference vectors", () => {
  for (const c of fixture.cases) {
    const probs = classifier.predict(Float32Array.from(c.input));
    assert.equal(topSign(classifier.labels, probs, "both").label, c.top);
    const worst = Math.max(...c.probs.map((p, i) => Math.abs(p - probs[i]!)));
    assert.ok(worst < 0.06, `probability drift ${worst}`);
  }
});

test("labels are LabelEncoder order: 1-9 then A-Z", () => {
  assert.deepEqual(classifier.labels.slice(0, 10), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "A"]);
  assert.equal(classifier.labels.length, 35);
});

test("sign set filter keeps only letters or numbers", () => {
  const probs = new Float32Array(35);
  probs[1] = 0.7; // "2"
  probs[30] = 0.2; // "V"
  assert.deepEqual(topSign(classifier.labels, probs, "letters"), { label: "V", p: Math.fround(0.2) });
  assert.equal(topSign(classifier.labels, probs, "numbers").label, "2");
});

test("hold commits once after HOLD_MS, rides out short gaps, and needs a release to repeat", () => {
  let s: HoldState = initialHold();
  const commits: string[] = [];
  const feed = (label: string | null, t: number, conf = 0.9) => {
    const step = stepHold(s, label, conf, t);
    s = step.state;
    if (step.commit) commits.push(step.commit);
    return step;
  };
  for (let t = 0; t <= HOLD_MS + 400; t += 33) feed("A", t);
  assert.deepEqual(commits, ["A"]);
  for (let t = 1300; t < 1500; t += 33) feed(null, t); // a gap shorter than GRACE_MS: still latched
  for (let t = 1500; t < 2600; t += 33) feed("A", t);
  assert.deepEqual(commits, ["A"]);
  for (let t = 2600; t < 2600 + GRACE_MS + 100; t += 33) feed(null, t); // hand lowered: released
  for (let t = 3200; t <= 3200 + HOLD_MS + 100; t += 33) feed("A", t);
  assert.deepEqual(commits, ["A", "A"]);

  // Flicker, dropped frames and a confidence dip pause the hold rather than reset it.
  s = initialHold();
  commits.length = 0;
  let t = 10000;
  for (let i = 0; i < 70; i++, t += 33) {
    if (i % 5 === 1) feed("B", t);
    else if (i % 5 === 3) feed(null, t);
    else if (i % 7 === 0) feed("C", t, 0.4);
    else feed("C", t);
  }
  assert.deepEqual(commits, ["C"]);

  // A stray first frame does not block the real sign.
  s = initialHold();
  commits.length = 0;
  feed("X", 20000);
  for (let t = 20033; t <= 20033 + HOLD_MS + 50; t += 33) feed("D", t);
  assert.deepEqual(commits, ["D"]);

  assert.equal(stepHold(initialHold(), "C", 0.3, 0).progress, 0, "low confidence never holds");
});
