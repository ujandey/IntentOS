import { describe, expect, it } from "vitest";
import { HttpError } from "../src/http";
import { parseRefineRequest, parseSpeakRequest } from "../src/validate";

const fail = (fn: () => unknown): [number, string] => {
  try {
    fn();
  } catch (e) {
    if (e instanceof HttpError) return [e.status, e.message];
    throw e;
  }
  throw new Error("did not throw");
};

describe("parseRefineRequest", () => {
  it("accepts a valid request and keeps the transcript untouched", () => {
    expect(parseRefineRequest({ name: "  Piyush ", transcript: "  swarm it  " })).toEqual({ name: "Piyush", transcript: "  swarm it  " });
  });

  it("rejects bad shapes and lengths", () => {
    expect(fail(() => parseRefineRequest([]))).toEqual([400, "Body must be a JSON object"]);
    expect(fail(() => parseRefineRequest({ transcript: "x" }))).toEqual([400, "name must be a string"]);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "   " }))).toEqual([400, "transcript must not be empty"]);
    expect(fail(() => parseRefineRequest({ name: "a".repeat(41), transcript: "x" }))).toEqual([400, "name is too long (max 40 characters)"]);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x".repeat(4001) }))).toEqual([
      400,
      "transcript is too long (max 4000 characters)",
    ]);
    expect(fail(() => parseRefineRequest({ name: "\u0001\u0002", transcript: "x" }))).toEqual([400, "name must not be empty"]);
  });

  it("validates answers", () => {
    const answers = [{ questionId: "q1", question: "Which backend?", answer: "Supabase" }];
    expect(parseRefineRequest({ name: "a", transcript: "x", answers }).answers).toEqual(answers);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x", answers: {} }))).toEqual([400, "answers must be an array"]);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x", answers: [{ questionId: "q1", question: "q" }] }))).toEqual([
      400,
      "answers[0].answer must be a string",
    ]);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x", answers: [answers[0], answers[0], answers[0], answers[0]] }))).toEqual([
      400,
      "answers has too many items (max 3)",
    ]);
  });

  it("validates engine", () => {
    expect(parseRefineRequest({ name: "a", transcript: "x", engine: "local" })).toEqual({ name: "a", transcript: "x", engine: "local" });
    expect(parseRefineRequest({ name: "a", transcript: "x", engine: "cloud" })).toEqual({ name: "a", transcript: "x", engine: "cloud" });
    expect(parseRefineRequest({ name: "a", transcript: "x" })).toEqual({ name: "a", transcript: "x" });
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x", engine: "gpu" }))).toEqual([400, 'engine must be "cloud", "local", "rules" or "gemini"']);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x", engine: null }))).toEqual([400, 'engine must be "cloud", "local", "rules" or "gemini"']);
    expect(fail(() => parseRefineRequest({ name: "a", transcript: "x", engine: 1 }))).toEqual([400, 'engine must be "cloud", "local", "rules" or "gemini"']);
  });

  it("counts characters, not UTF-16 units, for Devanagari and emoji", () => {
    expect(parseRefineRequest({ name: "😀".repeat(40), transcript: "x" }).name).toBe("😀".repeat(40));
  });
});

describe("parseSpeakRequest", () => {
  it("caps speak text at 300 characters", () => {
    expect(parseSpeakRequest({ text: "a".repeat(300) }).text.length).toBe(300);
    expect(fail(() => parseSpeakRequest({ text: "a".repeat(301) }))).toEqual([400, "text is too long (max 300 characters)"]);
  });
});

