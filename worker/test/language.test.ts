import { describe, expect, it } from "vitest";
import { detectLanguage } from "../src/language";
import { HINGLISH1, XQC1, XQC2 } from "./fixtures";

describe("detectLanguage", () => {
  it("labels the fixtures", () => {
    expect(detectLanguage(XQC1)).toBe("en");
    expect(detectLanguage(XQC2)).toBe("en");
    expect(detectLanguage(HINGLISH1)).toBe("hinglish");
  });

  it("labels Devanagari as hi and mixed script as hinglish", () => {
    expect(detectLanguage("मुझे एक वेबसाइट बनानी है")).toBe("hi");
    expect(detectLanguage("मुझे एक React website banani है with Google login")).toBe("hinglish");
  });

  it("keeps plain English with stray matches as en", () => {
    expect(detectLanguage("Do the thing and make the site load fast")).toBe("en");
  });
});

