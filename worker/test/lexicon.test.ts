import { describe, expect, it } from "vitest";
import { detectLexicon } from "../src/lexicon";
import { HINGLISH1, XQC1, XQC2 } from "./fixtures";

const counts = (text: string) => Object.fromEntries(detectLexicon(text).hits.map((h) => [h.id, h.count]));

describe("detectLexicon", () => {
  it("finds every phrase in xqc-1", () => {
    expect(counts(XQC1)).toEqual({ swarm: 2, git_thing: 1, not_sam_altman: 1, optimus_prime: 1 });
    expect(detectLexicon(XQC1).total).toBe(5);
  });

  it("finds every phrase in xqc-2", () => {
    expect(counts(XQC2)).toEqual({ gauntlet_loop: 1, maximum_tokens: 1, zerg: 1 });
    expect(detectLexicon(XQC2).total).toBe(3);
  });

  it("finds nothing in the Hinglish fixture", () => {
    expect(detectLexicon(HINGLISH1)).toEqual({ total: 0, hits: [] });
  });

  it("returns meaning and meme with each hit", () => {
    const swarm = detectLexicon("swarm it").hits[0]!;
    expect(swarm.phrase).toBe("swarm");
    expect(swarm.meaning).toBe("Split the work across parallel subagents");
    expect(swarm.meme.length).toBeGreaterThan(0);
  });

  it.each([
    ["SWARM EVERYTHING", "swarm"],
    ["we're swarming this", "swarm"],
    ["just do the git thing", "git_thing"],
    ["im not sam altman", "not_sam_altman"],
    ["I’m not Sam Altman", "not_sam_altman"],
    ["I am not Altman", "not_sam_altman"],
    ["gauntlet loop the hell out of this", "gauntlet_loop"],
    ["gauntlet-looping it", "gauntlet_loop"],
    ["max tokens", "maximum_tokens"],
    ["zerg everything", "zerg"],
    ["We want optimus   prime", "optimus_prime"],
  ])("matches variation %j as %s", (text, id) => {
    expect(detectLexicon(text).hits.map((h) => h.id)).toEqual([id]);
  });

  it("does not match unrelated words", () => {
    expect(detectLexicon("a swarthy zergling-free github thing with maximal tokenization").total).toBe(0);
  });
});

