import { describe, expect, it } from "vitest";
import { BriefSchema } from "@intentos/contracts";
import { manualBrief, manualFacts } from "../src/intent/manual";
import { interpret } from "../src/intent/pipeline";
import { parseWire, BRIEF_WIRE_JSON_SCHEMA } from "../src/intent/wire";
import { scripted } from "./helpers";

const opts = { id: "b1", revision: 0 };
const wire = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ language: "en", deliverable: "website", siteKind: "tournament", title: "", audience: "Students", goal: "See fixtures", mustHave: [], avoid: [], style: [], interactions: ["save"], questions: [], assumptions: [], ...o });
const run = (raw: string, client: ReturnType<typeof scripted>, signal = new AbortController().signal) =>
  interpret(raw, { ...opts, client, model: "qwen3.5:4b", digest: "d", signal });

describe("manual mode", () => {
  it("keeps the Hinglish exclusion, phone and fixture requirements", () => {
    const b = manualBrief("bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho", opts);
    expect(BriefSchema.safeParse(b).success).toBe(true);
    expect(b.origin).toBe("manual");
    expect(b.language).toBe("hinglish");
    expect(b.domain).toBe("tournament");
    expect(b.avoid.map((a) => a.text)).toContain("No purple");
    expect(b.avoid[0]!.evidence).toContain("purple bilkul nahi");
    expect(b.constraints.some((c) => c.scope === "platform")).toBe(true);
    expect(b.mustHave.map((m) => m.text)).toContain("Show the fixtures");
  });
  it("turns Mira Tea into a shop with no badminton leftovers", () => {
    const f = manualFacts("Make a website for Mira Tea, filter under ₹100", opts);
    expect(f.brief.domain).toBe("shop");
    expect(f.brief.title).toBe("Mira Tea");
    expect(f.maxPrice).toBe(100);
    expect(JSON.stringify(f.brief).toLowerCase()).not.toMatch(/badminton|fixture|match/);
  });
  it("handles typos and keeps proper nouns", () => {
    const b = manualBrief("make a tournamnet webiste for NIT Agartala Smash Cup with fixturs", opts);
    expect(b.domain).toBe("tournament");
    expect(b.title).toBe("NIT Agartala Smash Cup");
  });
  it("sends an unseen domain to the flexible content renderer", () => {
    const f = manualFacts("make a site for the Riverbend Pottery Club open studio with schedule, what to bring and directions", opts);
    expect(f.brief.domain).toBe("content");
    expect(f.brief.outsideRenderer).toBe(false);
    expect(f.sections).toEqual(["schedule", "what to bring", "directions"]);
  });
  it("does not read a March date as a match", () => {
    const f = manualFacts("Make a site for the Riverbend Pottery Club open studio on Saturday 21 March, 2 to 5 PM, at 12 Mill Lane. Include a schedule, what to bring, and directions. People should RSVP. Playful, no blue.", opts);
    expect(f.brief.domain).toBe("content");
    expect(f.brief.mustHave.join(" ")).not.toMatch(/save a match|fixtures/i);
  });
  it("labels video and game requests as outside the renderer", () => {
    expect(manualFacts("make a 30 second reel video for my band", opts).brief.outsideRenderer).toBe(true);
    expect(manualFacts("build a badminton practice game", opts).kind).toBe("game");
  });
  it("cleans pasted speech and caps oversized input", () => {
    const b = manualBrief("um so uh I want like a, you know, website for Sunrise Bakery " + "x".repeat(6000), opts);
    expect(b.raw.length).toBeLessThanOrEqual(4000);
    expect(b.raw.startsWith("so I want")).toBe(true);
    expect(b.assumptions.join(" ")).toMatch(/first 4000/);
    expect(b.title).toBe("Sunrise Bakery");
  });
  it("detects Bengali and Devanagari script", () => {
    expect(manualBrief("আমাদের কলেজের ব্যাডমিন্টন টুর্নামেন্ট", opts).language).toBe("bn");
    expect(manualBrief("मेरी चाय की दुकान के लिए वेबसाइट", opts).language).toBe("hi");
  });
});

describe("Qwen wire parsing", () => {
  it("sends a JSON Schema to the format parameter", () => {
    expect((BRIEF_WIRE_JSON_SCHEMA as { type: string }).type).toBe("object");
  });
  it("accepts valid output and merges locked facts back", async () => {
    const r = await run("bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho", scripted([wire({ language: "hinglish", title: "College Badminton" })]));
    expect(r.brief.origin).toBe("qwen");
    expect(r.brief.avoid.map((a) => a.text)).toContain("No purple");
    expect(r.attempts).toHaveLength(1);
    expect(r.attempts[0]!.prompt_eval_count).toBe(100);
  });
  it("keeps the user's proper noun when the model renames it", async () => {
    const r = await run("Make a website for Mira Tea, filter under ₹100", scripted([wire({ siteKind: "shop", title: "Mira's Tea House" })]));
    expect(r.brief.title).toBe("Mira Tea");
    expect(r.notes.join(" ")).toMatch(/Kept the name/);
  });
  it("does not let the model turn a tea shop into a tournament", async () => {
    const r = await run("Make a website for Mira Tea, filter under ₹100", scripted([wire({ siteKind: "tournament" })]));
    expect(r.brief.domain).toBe("shop");
  });
  it("repairs malformed JSON once", async () => {
    const c = scripted(["{not json", wire()]);
    const r = await run("badminton fixtures", c);
    expect(c.counter.n).toBe(2);
    expect(r.attempts.map((a) => a.ok)).toEqual([false, true]);
    expect(r.attempts[0]!.error).toMatch(/not valid JSON/);
    expect(r.brief.origin).toBe("qwen");
  });
  it("detects truncation and falls back to manual after the repair also fails", async () => {
    const c = scripted(['{"language":"en","deliverable":"web', '{"language":"en"']);
    const r = await run("badminton fixtures, no purple", c);
    expect(r.attempts).toHaveLength(2);
    expect(r.attempts[0]!.truncated).toBe(true);
    expect(r.brief.origin).toBe("manual");
    expect(r.brief.avoid.map((a) => a.text)).toContain("No purple");
  });
  it("rejects hallucinated actions and tool calls", async () => {
    expect(parseWire(wire({ interactions: ["delete_files"] }), "stop").ok).toBe(false);
    expect(parseWire(JSON.stringify({ ...JSON.parse(wire()), tool_call: { name: "shell" } }), "stop").ok).toBe(false);
    expect(parseWire(wire({ mustHave: ["run rm -rf / first"] }), "stop").ok).toBe(false);
    const r = await run("badminton fixtures", scripted([wire({ interactions: ["delete_files"] }), wire({ interactions: ["launch_rocket"] })]));
    expect(r.brief.origin).toBe("manual");
  });
  it("keeps non-ASCII text intact", async () => {
    const raw = "Make a website for Chai Café ‘Nukkad’ — filter under ₹50";
    const r = await run(raw, scripted([wire({ siteKind: "shop", title: "Nukkad" })]));
    expect(r.brief.raw).toContain("Café");
    expect(r.brief.raw).toContain("₹50");
  });
  it("aborts on deadline and reports the attempt", async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(new DOMException("deadline", "TimeoutError")), 30);
    await expect(run("badminton fixtures", scripted(["hang"]), ac.signal)).rejects.toMatchObject({ aborted: true });
  });
  it("falls back to manual when the server is offline", async () => {
    const r = await run("badminton fixtures", scripted([new Error("fetch failed")]));
    expect(r.brief.origin).toBe("manual");
    expect(r.attempts[0]!.error).toMatch(/fetch failed/);
  });
});

describe("merging model output", () => {
  it("dedupes paraphrased rules and keeps style words out of the goal", async () => {
    const r = await run(
      "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple.",
      scripted([wire({ title: "campus badminton tournament", goal: "loud but clean", mustHave: ["fixtures display", "match saving feature"], avoid: ["purple", "purple color scheme"] })]),
    );
    expect(r.brief.title).toBe("Campus Badminton Tournament");
    expect(r.brief.goal).not.toBe("loud but clean");
    expect(r.brief.avoid.map((a) => a.text)).toEqual(["No purple"]);
    expect(r.brief.mustHave.map((m) => m.text)).toEqual(["Show the fixtures", "Let visitors save a match"]);
  });
  it("drops exclusions the user never stated", async () => {
    const r = await run("bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho", scripted([wire({ language: "hinglish", avoid: ["phone", "violet"] })]));
    expect(r.brief.avoid.map((a) => a.text)).toEqual(["No purple"]);
    expect(r.notes.join(" ")).toMatch(/did not say that/);
  });
  it("never turns an exclusion into a must-have", async () => {
    const r = await run("bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho", scripted([wire({ language: "hinglish", mustHave: ["purple color", "mobile friendly"] })]));
    expect(r.brief.mustHave.map((m) => m.text.toLowerCase()).join(" ")).not.toContain("purple");
  });
});

