import { describe, expect, it } from "vitest";
import { FALLBACK_NOTE } from "../src/guards";
import type { EngineId } from "../../shared/contract";
import type { ChatRun } from "../src/intent";
import { refine } from "../src/refine";
import { HINGLISH1, XQC1 } from "./fixtures";

const reply = (obj: unknown, usage = { prompt_tokens: 500, completion_tokens: 200, neurons: 70 }) => ({
  choices: [{ message: { role: "assistant", content: typeof obj === "string" ? obj : JSON.stringify(obj), reasoning: null } }],
  usage,
});

function scripted(...outputs: unknown[]): ChatRun {
  return answeredBy(["cloud"], ...outputs);
}

function answeredBy(engines: EngineId[], ...outputs: unknown[]): ChatRun {
  let i = 0;
  return async () => {
    const engine = engines[Math.min(i, engines.length - 1)]!;
    const out = outputs[i++];
    if (out instanceof Error) throw out;
    return { out, source: "test", engine };
  };
}

const goodDraft = {
  goal: "Build a sign-up website for a college fest that survives heavy traffic.",
  said: [
    { text: "Google login", quote: "login google wala chahiye" },
    { text: "Use React", quote: "translated: use React please" },
  ],
  inferred: [{ text: "Many people sign up at once", quote: "jab sab ek saath aaye the" }],
  suggested: ["Load-test the sign-up flow"],
  unknowns: ["Expected peak number of users"],
  question: { text: "Where should sign-ups be stored?", options: ["Firebase", "Supabase", "Not sure"] },
  prompt: "Build a React sign-up website for a college fest with Google login. It must not crash under load.",
};

describe("refine", () => {
  it("builds a report from valid model output", async () => {
    const { report, diagnostics } = await refine(scripted(reply(goodDraft)), { name: "a", transcript: HINGLISH1 }, "run-1");
    expect(report.runId).toBe("run-1");
    expect(report.transcript).toBe(HINGLISH1);
    expect(report.language).toBe("hinglish");
    expect(report.said).toEqual([{ text: "Google login", quote: "login google wala chahiye" }]);
    expect(report.question?.options).toEqual(["Firebase", "Supabase", "Not sure"]);
    expect(report.tokens.engineIn).toBe(500);
    expect(report.tokens.engineOut).toBe(200);
    expect(report.kit.map((k) => k.path)).toEqual(["AGENTS.review.md", "skills.md", ".mcp.json", "DESIGN-DIRECTION.md", "setup-tools.sh"]);
    expect(report.web?.chosen).toBeTruthy();
    expect(report.prompt).toContain("## Build plan (tailored)");
    expect(diagnostics).toEqual({ attempts: 1, sources: ["test"], neurons: 70, droppedQuotes: 1, fallback: false, failures: [] });
  });

  it("strips think blocks and code fences", async () => {
    const text = "<think>hmm</think>\n```json\n" + JSON.stringify(goodDraft) + "\n```";
    const { diagnostics } = await refine(scripted(reply(text)), { name: "a", transcript: HINGLISH1 });
    expect(diagnostics.fallback).toBe(false);
  });

  it("retries once on invalid output and counts tokens from both calls", async () => {
    const { report, diagnostics } = await refine(scripted(reply("not json"), reply(goodDraft)), { name: "a", transcript: HINGLISH1 });
    expect(diagnostics.attempts).toBe(2);
    expect(diagnostics.failures).toEqual(["not an object"]);
    expect(report.tokens.engineIn).toBe(1000);
    expect(report.goal).toBe(goodDraft.goal);
  });

  it("falls back safely after two failures and keeps the transcript unchanged", async () => {
    const transcript = "  " + XQC1 + "\n";
    const { report, diagnostics } = await refine(scripted(new Error("boom"), reply({ goal: "x" })), { name: "a", transcript });
    expect(diagnostics).toEqual({
      attempts: 2,
      sources: ["test"],
      neurons: 70,
      droppedQuotes: 0,
      fallback: true,
      failures: ["model error", "missing prompt"],
    });
    expect(report.transcript).toBe(transcript);
    expect(report.unknowns).toEqual([FALLBACK_NOTE]);
    expect(report.question).toBeNull();
    expect(report.xqc.total).toBe(5);
    expect(report.prompt).toContain("Split the work across parallel subagents.");
  });

  it("asks no question once answers are given", async () => {
    const { report } = await refine(scripted(reply(goodDraft)), {
      name: "a",
      transcript: HINGLISH1,
      answers: [{ questionId: "q1", question: "Where should sign-ups be stored?", answer: "Supabase" }],
    });
    expect(report.question).toBeNull();
    expect(report.kit[0]!.content).toContain("- Supabase (user answered: Where should sign-ups be stored?)");
  });

  it("adds lexicon instructions the model forgot", async () => {
    const { report } = await refine(scripted(reply({ ...goodDraft, said: [], inferred: [], prompt: "Build the thing." })), {
      name: "a",
      transcript: XQC1,
    });
    expect(report.prompt).toBe(
      [
        "Build the thing.",
        "",
        "Working style:",
        "- Split the work across parallel subagents.",
        "- Initialise a git repository and commit work in small steps.",
        "- The user is not technical. Make the changes yourself, do not ask the user to edit code.",
        "- Aim for the highest quality bar, not a minimal version.",
      ].join("\n"),
    );
  });
});

describe("refine engine report", () => {
  const CLOUD = "Cloud: Qwen 3.8 27B on Workers AI";
  const LOCAL = "Local: fine-tuned Qwen3-4B (via Cloudflare Tunnel)";

  it("reports Cloud when Cloud was asked for", async () => {
    const { report } = await refine(scripted(reply(goodDraft)), { name: "a", transcript: HINGLISH1, engine: "cloud" });
    expect(report.engine).toEqual({ id: "cloud", label: CLOUD, fellBack: false });
  });

  it("reports Cloud without fallback when no engine was given", async () => {
    const { report } = await refine(scripted(reply(goodDraft)), { name: "a", transcript: HINGLISH1 });
    expect(report.engine).toEqual({ id: "cloud", label: CLOUD, fellBack: false });
  });

  it("reports Local when Local answered", async () => {
    const { report } = await refine(answeredBy(["local"], reply(goodDraft)), { name: "a", transcript: HINGLISH1, engine: "local" });
    expect(report.engine).toEqual({ id: "local", label: LOCAL, fellBack: false });
  });

  it("reports a fallback when Local was asked for and Cloud answered", async () => {
    const { report } = await refine(answeredBy(["cloud"], reply(goodDraft)), { name: "a", transcript: HINGLISH1, engine: "local" });
    expect(report.engine).toEqual({ id: "cloud", label: CLOUD, fellBack: true });
  });

  it("reports the engine of the last answer after a retry", async () => {
    const { report } = await refine(answeredBy(["local", "cloud"], reply("not json"), reply(goodDraft)), {
      name: "a",
      transcript: HINGLISH1,
      engine: "local",
    });
    expect(report.engine).toEqual({ id: "cloud", label: CLOUD, fellBack: true });
  });
});

it("keeps clarification and technical suggestions in the voice result even on fallback",async()=>{
 const transcript="It should look smooth and cool with scrolling";
 const {report:r}=await refine(scripted(reply("invalid"),reply("invalid")),{name:"test",transcript});
 expect(r.question?.id).toBe("scroll");
 expect(r.prompt).toContain("Parallax scrolling (optional");
 const {report:s}=await refine(scripted(reply("invalid"),reply("invalid")),{name:"test",transcript,answers:[{questionId:"scroll",question:r.question!.text,answer:"Snap to each section"}]});
 expect(s.question).toBeNull();
 expect(s.prompt).toContain("Scroll snap");
 expect(s.prompt).not.toContain("Parallax scrolling");
});

it("carries an unlisted model proposal into the agent prompt only with evidence",async()=>{
 const transcript="Build a website where headings stay together with the following paragraph";
 const mappings=[{term:"Keep with next",quote:"headings stay together",check:"A heading never ends a page alone"},{term:"Fake",quote:"invented quote",check:"invalid"}];
 const {report}=await refine(scripted(reply({...goodDraft,mappings,said:[{text:"website",quote:"Build a website"}]})),{name:"test",transcript});
 expect(report.prompt).toContain("Keep with next");
 expect(report.prompt).not.toContain("Fake");
});

