import { describe, expect, it } from "vitest";
import { ensureLexiconInPrompt, FALLBACK_NOTE, fallbackDraft, guardDraft, quoteInTranscript } from "../src/guards";
import { detectLexicon } from "../src/lexicon";
import { HINGLISH1, XQC1 } from "./fixtures";

const base = {
  goal: "Build a sign-up site for a college fest.",
  said: [],
  inferred: [],
  suggested: [],
  unknowns: [],
  question: null,
  prompt: "Build a sign-up website.",
};

describe("quoteInTranscript", () => {
  it("accepts verbatim quotes ignoring case, whitespace and edge punctuation", () => {
    expect(quoteInTranscript("do the git thing", XQC1)).toBe(true);
    expect(quoteInTranscript("  Swarm   every file at once. ", XQC1)).toBe(true);
    expect(quoteInTranscript("\"login google wala chahiye\"", HINGLISH1)).toBe(true);
  });

  it("rejects paraphrases, translations and tiny quotes", () => {
    expect(quoteInTranscript("run git for me", XQC1)).toBe(false);
    expect(quoteInTranscript("the site must not crash", HINGLISH1)).toBe(false);
    expect(quoteInTranscript("", XQC1)).toBe(false);
    expect(quoteInTranscript("I", XQC1)).toBe(false);
  });

  it("matches curly apostrophes against straight ones", () => {
    expect(quoteInTranscript("I’m not Sam Altman", XQC1)).toBe(true);
  });
});

describe("guardDraft", () => {
  it("drops evidence whose quote is not in the transcript and counts drops", () => {
    const r = guardDraft(
      {
        ...base,
        said: [
          { text: "Google login", quote: "login google wala chahiye" },
          { text: "Must not crash", quote: "the site should never crash" },
        ],
        inferred: [{ text: "Many users at once", quote: "jab sab ek saath aaye the" }, { text: "x", quote: "" }],
      },
      HINGLISH1,
      false,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.draft.said).toEqual([{ text: "Google login", quote: "login google wala chahiye" }]);
    expect(r.value.draft.inferred).toEqual([{ text: "Many users at once", quote: "jab sab ek saath aaye the" }]);
    expect(r.value.droppedQuotes).toBe(2);
  });

  it("rejects output without goal or prompt, or with a non-English prompt", () => {
    expect(guardDraft(null, XQC1, false)).toEqual({ ok: false, reason: "not an object" });
    expect(guardDraft({ ...base, goal: "" }, XQC1, false)).toEqual({ ok: false, reason: "missing goal" });
    expect(guardDraft({ ...base, prompt: 3 }, XQC1, false)).toEqual({ ok: false, reason: "missing prompt" });
    expect(guardDraft({ ...base, prompt: "एक वेबसाइट बनाओ" }, XQC1, false)).toEqual({ ok: false, reason: "prompt is not English" });
    expect(guardDraft({ ...base, prompt: "bhai ek website banani hai, login chahiye" }, XQC1, false)).toEqual({
      ok: false,
      reason: "prompt is not English",
    });
  });

  it("keeps a question only with exactly three distinct options", () => {
    const good = guardDraft({ ...base, question: { text: "Which backend?", options: ["Firebase", "Supabase", "Node"] } }, XQC1, false);
    expect(good.ok && good.value.draft.question).toEqual({ id: "q1", text: "Which backend?", options: ["Firebase", "Supabase", "Node"] });

    const bad = guardDraft({ ...base, question: { text: "Which backend?", options: ["Firebase", "Firebase", "Node"] } }, XQC1, false);
    expect(bad.ok && bad.value.draft.question).toBeNull();
    expect(bad.ok && bad.value.draft.unknowns).toEqual(["Which backend?"]);
  });

  it("never asks a question once answers are present", () => {
    const r = guardDraft({ ...base, question: { text: "Which backend?", options: ["A", "B", "C"] } }, XQC1, true);
    expect(r.ok && r.value.draft.question).toBeNull();
    expect(r.ok && r.value.draft.unknowns).toEqual([]);
  });

  it("coerces junk list items and dedupes", () => {
    const r = guardDraft({ ...base, suggested: ["Use a queue", "use a queue", 5, "", null], unknowns: "nope" }, XQC1, false);
    expect(r.ok && r.value.draft.suggested).toEqual(["Use a queue"]);
    expect(r.ok && r.value.draft.unknowns).toEqual([]);
  });
});

describe("ensureLexiconInPrompt", () => {
  it("appends meanings the model left out", () => {
    const lex = detectLexicon("swarm it, do the git thing");
    expect(ensureLexiconInPrompt("Build it. Use parallel subagents.", lex)).toBe(
      "Build it. Use parallel subagents.\n\nWorking style:\n- Initialise a git repository and commit work in small steps.",
    );
  });

  it("leaves the prompt alone when nothing is missing", () => {
    expect(ensureLexiconInPrompt("Build it.", detectLexicon("no phrases"))).toBe("Build it.");
  });
});

describe("fallbackDraft", () => {
  it("builds a safe English report from deterministic parts", () => {
    const d = fallbackDraft(XQC1, detectLexicon(XQC1), true);
    expect(d.unknowns).toEqual([FALLBACK_NOTE]);
    expect(d.said).toEqual([]);
    expect(d.question).toBeNull();
    expect(d.prompt).toContain("- Split the work across parallel subagents.");
    expect(d.prompt).toContain(XQC1.trim());
  });

  it("flags a non-English transcript for translation", () => {
    expect(fallbackDraft(HINGLISH1, detectLexicon(HINGLISH1), false).prompt).toContain("not in English; translate it before acting");
  });
});

