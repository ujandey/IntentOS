import { it, expect } from "vitest";
import { advise, terms, guidance, shield } from "../../../shared/advisor";
import { inspectExport } from "../src/server/shield";
import { SAMPLE_TOURNAMENT } from "@intentos/contracts";
import { renderSiteHTML } from "@intentos/renderer";
import { makeApp, waitFor } from "./helpers";
import { unzipSync, strFromU8 } from "fflate";
const examples = [
  ["The mountains drift more slowly than the trees", "Parallax scrolling"],
  ["light bouncing from the red wall should tint the hallway", "Global illumination"],
  ["add darkness in the corners where surfaces meet", "Ambient occlusion"],
  ["the monster should remember my favorite hiding spots", "Player modeling"],
  ["don't send search calls while I'm typing", "Debouncing"],
  ["make the music softer when the narrator speaks", "Audio ducking"],
  ["let players jump after stepping off a ledge", "Coyote time"],
  ["charge only once despite retries", "Idempotency"],
  ["render only visible table rows", "List virtualization"],
  ["put visible light beams in dusty air", "Volumetric lighting"],
  ["each keypress should not fire a search request; wait for a typing pause", "Debouncing"],
  ["phone pe sahi dikhe please", "Responsive design"],
] as const;
for (const [raw, term] of examples) it(raw, () => expect(terms(raw).map((t) => t.name)).toContain(term));
it("separates ambiguity from confirmation", () => {
  const raw = "it should look smooth and cool with scrolling";
  expect(advise(raw).question?.id).toBe("scroll");
  expect(advise(raw).hits.find((t) => t.name === "Parallax scrolling")?.reason).toBe("option");
  expect(advise(raw, ["Scroll snap"]).hits.map((h) => h.name)).toEqual(["Scroll snap"]);
  expect(terms("avoid parallax scrolling, just smooth scrolling").map((h) => h.name)).toEqual(["Smooth scrolling"]);
  expect(terms("do not use ambient occlusion or bloom")).toHaveLength(0);
  expect(terms("make it cooler")).toHaveLength(0);
});
it("responds to intent and preferences", () => {
  expect(advise("PostgreSQL Redis Zod").mode).toBe("technical");
  expect(advise("React Redis Zod choose for me").mode).toBe("guided");
  expect(advise("horror monster first person").mode).toBe("collaborative");
  expect(advise("I need an app for my shop").question?.id).toBe("purpose");
  expect(advise("I need an app for my shop", ["credit ledger"]).question).toBeUndefined();
  expect(shield("OTP login and payments").length).toBeGreaterThanOrEqual(3);
  expect(guidance("plain static page")).not.toContain("OTP");
});
it("enforces the approved offline runtime", () => {
  const html = renderSiteHTML(SAMPLE_TOURNAMENT, { mode: "export", goal: null, nonce: null, assets: { courtSvg: null } });
  expect(inspectExport(html).status).toBe("pass");
  for (const changed of [
    html.replace("connect-src", "connect-other"),
    html.replace("<script>", "<script>/*altered*/"),
    html.replace("<body>", "<body><form></form>"),
  ])
    expect(inspectExport(changed).status).toBe("fail");
});
it("shop workflow is chosen before render; credit produces private plan, no public catalogue", async () => {
  const s = await makeApp();
  try {
    const raw = "mai ek dukandaar hu mujhe apne dukan ke liye ek app chahiye";
    const id = (await s.call("POST", "/api/projects", { raw })).json().project.id;
    const url = "/api/projects/" + id;
    await s.call("POST", url + "/interpret", { raw, mode: "manual" });
    const p = await waitFor(
      () => s.store.get(id),
      (x) => x.state === "choices",
    );
    expect(p.questions[0]?.id).toBe("purpose");
    const updated = await s.call("POST", url + "/answer", { questionId: "purpose", optionId: "2" });
    expect(updated.json().project.plan.kind).toBe("ledger");
    const zip = unzipSync((await s.call("GET", url + "/export.zip")).res.rawPayload);
    expect(zip["index.html"]).toBeUndefined();
    expect(strFromU8(zip["ENGINEERING.md"]!)).toContain("credit ledger");
  } finally {
    await s.app.close();
  }
});
it("does not put shuttle assets in an unrelated game or force an RSVP for an unsupported 3D brief", async () => {
  const s = await makeApp();
  try {
    for (const raw of [
      "make a horror game where the monster learns my tactics",
      "make a luxury watch website with 3D animations",
    ]) {
      const id = (await s.call("POST", "/api/projects", { raw })).json().project.id;
      await s.call("POST", "/api/projects/" + id + "/interpret", { raw, mode: "manual" });
      const p = await waitFor(
        () => s.store.get(id),
        (x) => ["ready", "needs-review"].includes(x.state),
      );
      expect(p.plan).toBeTruthy();
      expect(p.spec).toBeNull();
      expect(JSON.stringify(p.plan)).not.toMatch(/shuttle|court lines|rsvp/i);
      expect(p.assets).toHaveLength(0);
    }
  } finally {
    await s.app.close();
  }
});
it("puts only the confirmed scroll choice into the handoff", async () => {
  const s = await makeApp();
  try {
    const raw = "make a game with cool smooth scrolling";
    const id = (await s.call("POST", "/api/projects", { raw })).json().project.id;
    const url = "/api/projects/" + id;
    await s.call("POST", url + "/interpret", { raw, mode: "manual" });
    await waitFor(
      () => s.store.get(id),
      (x) => x.state === "ready",
    );
    await s.call("POST", url + "/answer", { questionId: "scroll", optionId: "2" });
    const zip = unzipSync((await s.call("GET", url + "/export.zip")).res.rawPayload);
    for (const f of ["ENGINEERING.md", "PLAN.md"]) {
      expect(strFromU8(zip[f]!)).toContain("Scroll snap");
      expect(strFromU8(zip[f]!)).not.toContain("Parallax scrolling");
    }
  } finally {
    await s.app.close();
  }
});

import { manualFacts } from "../src/intent/manual";
import { mergeWire } from "../src/intent/pipeline";
import { proposals } from "../../../shared/openTerms";
import { nextTaskPrompt } from "../src/server/handoff";
import type { Project } from "../src/shared/project";

it("preserves open vocabulary in the handoff without elevating it to a requirement",()=>{
 const raw="Build a website where images appear only as they approach the screen. Avoid infinite lists.";
 const facts=manualFacts(raw,{id:"test",revision:1});
 const {brief}=mergeWire(facts,{language:"en",deliverable:"website",siteKind:"content",title:"Photos",audience:"",goal:raw,mustHave:[],avoid:[],style:[],interactions:[],questions:[],assumptions:[],mappings:[
 {term:"Intersection Observer",quote:"images appear only as they approach the screen",check:"Offscreen images wait until close to view"},
 {term:"Infinite scroll",quote:"infinite lists",check:"Append more items"}]});
 expect(proposals(brief)).toHaveLength(1);
 expect(nextTaskPrompt({brief,name:"test"} as Project,[])).toContain("Consider Intersection Observer");
});

