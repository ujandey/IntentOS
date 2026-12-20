import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { renderPracticeHTML } from "../src";
import { PRACTICE_RUNTIME } from "../src/runtime.generated";
import { shuttleHitWav } from "../src/wav";

const palette = { bg: "#E9E6DC", surface: "#FFFFFF", ink: "#191B1A", muted: "#6B6E6C", accent: "#2F6B4F", accentInk: "#FFFFFF" };

describe("renderPracticeHTML", () => {
  const html = renderPracticeHTML({ palette, title: 'Club <night> "practice"', seed: 42 });

  it("is one self-contained document whose CSP allows only the inline runtime and blocks the network", () => {
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!.replace(/&#39;/g, "'");
    const hash = createHash("sha256").update(PRACTICE_RUNTIME, "utf8").digest("base64");
    expect(csp).toContain(`script-src 'sha256-${hash}'`);
    for (const d of ["default-src 'none'", "connect-src 'none'", "img-src 'none'", "font-src 'none'", "worker-src 'none'", "form-action 'none'"]) expect(csp).toContain(d);
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);
    expect(html.split("<script>").length).toBe(2);
  });

  it("escapes the title, labels the prototype and carries the three.js licence notice", () => {
    expect(html).toContain("<h1>Club &lt;night&gt; &quot;practice&quot;</h1>");
    expect(html).not.toContain("<night>");
    expect(html).toContain("Practice prototype");
    expect(html).toContain("Bundled: three.js 0.187.0");
    expect(html).toContain("Permission is hereby granted");
    expect(html).not.toMatch(/\u2014/);
  });

  it("rejects bad palettes and seeds", () => {
    expect(() => renderPracticeHTML({ palette: { ...palette, accent: "red" }, title: "x", seed: 1 })).toThrow(/palette.accent/);
    expect(() => renderPracticeHTML({ palette, title: "x", seed: -1 })).toThrow(/seed/);
    expect(() => renderPracticeHTML({ palette, title: "x", seed: 1.5 })).toThrow(/seed/);
  });
});

describe("procedural shuttle sound", () => {
  it("is a valid short 16-bit mono WAV that is audible and does not clip", () => {
    const wav = shuttleHitWav();
    const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe("RIFF");
    expect(v.getUint32(4, true)).toBe(wav.byteLength - 8);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint16(34, true)).toBe(16);
    let peak = 0;
    for (let i = 44; i < wav.byteLength; i += 2) peak = Math.max(peak, Math.abs(v.getInt16(i, true)) / 32768);
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThan(1);
    expect((wav.byteLength - 44) / 2 / 44_100).toBeCloseTo(0.16, 2);
  });
});
