import { describe, expect, it } from "vitest";
import { manualBrief } from "../src/intent/manual";
import { contrastRatio } from "../src/shared/color";
import { buildDirections, factsFromBrief } from "../src/shared/directions";
import { paletteViolations, PALETTES } from "../src/shared/palettes";
import { emptyModel, features, score, updatePairwise } from "../src/shared/preference";

const dirs = (raw: string) => {
  const b = manualBrief(raw, { id: "b", revision: 0 });
  return { b, d: buildDirections(b, factsFromBrief(b), "site-x") };
};

describe("directions", () => {
  it.each([
    "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple.",
    "Make a website for Mira Tea, filter under ₹100",
    "make a site for the Riverbend Pottery Club open studio with schedule, what to bring and directions",
  ])("are structurally distinct on identical content: %s", (raw) => {
    const { d } = dirs(raw);
    expect(d).toHaveLength(3);
    expect(new Set(d.map((x) => x.spec.layout)).size).toBe(3);
    expect(new Set(d.map((x) => x.spec.tokens.typePair)).size).toBe(3);
    expect(new Set(d.map((x) => JSON.stringify(x.spec.tokens.palette))).size).toBe(3);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const a = d[i]!.spec.tokens;
        const b = d[j]!.spec.tokens;
        const differing = (["typeScale", "density", "radiusPx", "motion", "typePair"] as const).filter((k) => a[k] !== b[k]).length;
        expect(differing).toBeGreaterThanOrEqual(3);
      }
    const c = d.map((x) => JSON.stringify(x.spec.content));
    expect(new Set(c).size).toBe(1);
  });
  it("enforces no purple with a hue check on every authored token", () => {
    const withBan = dirs("night site for our campus badminton tournament, no purple");
    for (const x of withBan.d) expect(paletteViolations(x.spec.tokens.palette, ["purple"])).toEqual([]);
    const without = dirs("night site for our campus badminton tournament");
    expect(without.d.some((x) => paletteViolations(x.spec.tokens.palette, ["purple"]).length > 0)).toBe(true);
  });
  it("Mira Tea has shop content only", () => {
    const { d } = dirs("Make a website for Mira Tea, filter under ₹100");
    const s = d[0]!.spec;
    expect(s.domain).toBe("shop");
    expect(s.content.kind === "shop" && s.content.filters.some((f) => f.kind === "maxPrice" && f.value === 100)).toBe(true);
    expect(JSON.stringify(d).toLowerCase()).not.toMatch(/badminton|fixture|court/);
  });
  it("every palette is readable", () => {
    for (const p of PALETTES) {
      expect(contrastRatio(p.palette.ink, p.palette.bg), p.id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.palette.ink, p.palette.surface), p.id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.palette.accentInk, p.palette.accent), p.id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.palette.muted, p.palette.bg), p.id).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("marks content as sample and invents no dates", () => {
    const { d } = dirs("campus badminton tournament");
    const c = d[0]!.spec.content;
    expect(c.sample).toBe(true);
    expect(c.kind === "tournament" && c.event.dateText).toBeNull();
  });
});

describe("pairwise preference", () => {
  it("a repeated preference raises the intended score and leaves uncompared dims alone", () => {
    const { d } = dirs("campus badminton tournament");
    const dense = d.find((x) => x.spec.layout === "newspaper")!.spec;
    const roomy = d.find((x) => x.spec.layout === "poster")!.spec;
    let m = emptyModel();
    const before = score(m, features(dense));
    for (let i = 0; i < 5; i++) m = updatePairwise(m, features(dense), features(roomy), ["density"]);
    expect(m.weights.density).toBeGreaterThan(0);
    expect(score(m, features(dense))).toBeGreaterThan(before);
    expect(m.weights.layout).toBe(0);
    expect(m.weights.type).toBe(0);
    const once = updatePairwise(emptyModel(), features(dense), features(roomy), ["density"]).weights.density;
    expect(m.weights.density).toBeGreaterThan(once);
  });
  it("regularisation keeps weights bounded", () => {
    let m = emptyModel();
    const a = { layout: 1, density: 1, motion: 1, type: 1, contrast: 1 };
    const b = { layout: 0, density: 0, motion: 0, type: 0, contrast: 0 };
    for (let i = 0; i < 500; i++) m = updatePairwise(m, a, b);
    for (const v of Object.values(m.weights)) expect(Math.abs(v)).toBeLessThan(10);
  });
});

