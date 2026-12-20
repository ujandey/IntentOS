import { describe, expect, it } from "vitest";
import { countTokens, tokenReport } from "../src/tokens";
import { HINGLISH1, XQC1, XQC2 } from "./fixtures";

describe("tokens", () => {
  it("counts cl100k tokens", () => {
    expect(countTokens("hello world")).toBe(2);
    expect(countTokens("")).toBe(0);
  });

  it("computes saved and savedPct to one decimal", () => {
    const r = tokenReport("one two three four", "one", 100, 20);
    expect(r).toEqual({ raw: 4, refined: 1, saved: 3, savedPct: 75, engineIn: 100, engineOut: 20, method: "estimate" });
  });

  it("reports negative savings when the prompt is longer", () => {
    const r = tokenReport("hi", "hello there my friend", 0, 0);
    expect(r.saved).toBe(r.raw - r.refined);
    expect(r.saved).toBeLessThan(0);
  });

  it("returns zero savedPct for an empty transcript", () => {
    expect(tokenReport("", "x", 0, 0).savedPct).toBe(0);
  });

  it("counts the fixtures", () => {
    expect(countTokens(XQC1)).toBe(92);
    expect(countTokens(XQC2)).toBe(83);
    expect(countTokens(HINGLISH1)).toBe(88);
  });
});

