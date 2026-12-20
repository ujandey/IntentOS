import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBroker, type IntentBroker } from "../src/broker";
import { parseWav, encodeWav16, synthSfx, WavParseError } from "../src/wav";
import { OUTLINE_MIME } from "../src/adapters/slides-html";
import { svgProblems } from "../src/svg";
import { req, tempDir } from "./helpers";

let b: IntentBroker;
const sig = () => new AbortController().signal;
const run = (r: ReturnType<typeof req>[]) => b.run(r, { signal: sig(), onEvent: () => undefined, consented: [] });
const text = async (id: string) => new TextDecoder().decode((await b.artifactBytes(id))!);

beforeAll(async () => {
  const { dir } = await tempDir("local");
  b = await createBroker({ dataDir: dir, allowRemote: false, budgetInr: 0, defaults: { stitch: false } });
});
afterAll(() => b.dispose());

describe("audio.sfx_wav", () => {
  it("synthesises an original shuttle hit and whistle that parse as valid RIFF PCM", async () => {
    const { receipts } = await run([req("hit", "audio.sfx_wav", "audio/wav", { constraints: { sound: "shuttle_hit" } }), req("whistle", "audio.sfx_wav", "audio/wav", { constraints: { sound: "whistle" } })]);
    expect(receipts.map((r) => r.outcome)).toEqual(["ok", "ok"]);
    const hit = parseWav((await b.artifactBytes(receipts[0]!.artifacts[0]!))!);
    expect(hit).toMatchObject({ audioFormat: 1, channels: 1, sampleRate: 44100, bitsPerSample: 16, blockAlign: 2, byteRate: 88200 });
    expect(hit.durationSec).toBeCloseTo(0.18, 2);
    expect(hit.peak).toBeGreaterThan(0.3);
    const whistle = parseWav((await b.artifactBytes(receipts[1]!.artifacts[0]!))!);
    expect(whistle.durationSec).toBeCloseTo(0.65, 2);
    expect(receipts[0]!.decision.chosen).toBe("sfx-wav.procedural");
  });

  it("is deterministic and rejects corrupt headers", () => {
    const a = encodeWav16(synthSfx("shuttle_hit"));
    expect(encodeWav16(synthSfx("shuttle_hit"))).toEqual(a);
    const broken = a.slice();
    broken[4] = 0;
    expect(() => parseWav(broken)).toThrow(WavParseError);
    expect(() => parseWav(a.slice(0, 20))).toThrow("shorter than a WAV header");
  });
});

describe("slides.html", () => {
  it("renders a typed outline with print styles and keyboard navigation", async () => {
    const outline = { title: "Campus Night Smash", subtitle: "Finals briefing", slides: [{ heading: "Schedule", points: ["Court 1 at 6 pm", "Court 2 at 7 pm"] }, { heading: "Rules <b>", points: ["Best of three"], note: "Bring shoes" }] };
    const art = await b.importArtifact(new TextEncoder().encode(JSON.stringify(outline)), { mediaType: OUTLINE_MIME, source: "test", license: "original", attribution: null });
    const { receipts } = await run([req("deck", "slides.html", "text/html", { inputArtifactIds: [art.id] })]);
    expect(receipts[0]!.outcome).toBe("ok");
    const html = await text(receipts[0]!.artifacts[0]!);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.match(/<section class="slide/g)!.length).toBe(3);
    expect(html).toContain('data-slide-count="3"');
    expect(html).toContain("@media print");
    expect(html).toContain("break-after:page");
    expect(html).toMatch(/ArrowRight[\s\S]*ArrowLeft[\s\S]*Home[\s\S]*End/);
    expect(html).toContain("Rules &lt;b&gt;");
    expect(html).not.toMatch(/<script[^>]+src=/);
  });

  it("builds from constraints and switches to formal typography", async () => {
    const { receipts } = await run([req("deck2", "slides.html", "text/html", { constraints: { title: "Budget review", slide1: "Costs|Venue ₹4000|Shuttles ₹1200", tone: "formal" } })]);
    const html = await text(receipts[0]!.artifacts[0]!);
    expect(html).toContain("Georgia");
    expect(html).toContain("<li>Venue ₹4000</li>");
  });

  it("fails clearly on an invalid outline", async () => {
    const { receipts } = await run([req("deck3", "slides.html", "text/html", { constraints: {} })]);
    expect(receipts[0]!.outcome).toBe("failed");
    expect(receipts[0]!.limitations[0]).toMatch(/outline invalid/);
  });
});

describe("image.court_svg two providers", () => {
  it("defaults to the library and can route through MCP by preference, both producing valid identical SVG", async () => {
    const constraints = { bg: "#101820", accent: "#ff5a1f", width: 800 };
    const [lib, viaMcp] = await Promise.all([
      run([req("court-lib", "image.court_svg", "image/svg+xml", { constraints })]),
      run([req("court-mcp", "image.court_svg", "image/svg+xml", { constraints: { ...constraints, preferTransport: "mcp_stdio" } })]),
    ]);
    expect(lib.receipts[0]!.decision.chosen).toBe("court-svg.library");
    expect(lib.receipts[0]!.decision.explanation).toBe("Chose court-svg.library for image.court_svg over court-svg.mcp because it has the shorter declared timeout.");
    expect(viaMcp.receipts[0]!.decision.chosen).toBe("court-svg.mcp");
    expect(viaMcp.receipts[0]!.limitations[0]).toMatch(/^MCP generate_court_svg took \d+ ms, result sha256 [0-9a-f]{12}\.$/);
    const a = await text(lib.receipts[0]!.artifacts[0]!);
    const c = await text(viaMcp.receipts[0]!.artifacts[0]!);
    expect(svgProblems(a)).toEqual([]);
    expect(c).toBe(a);
    expect(a).toContain('fill="#101820"');
  });
});

describe("assets.search", () => {
  it("finds original catalogue assets and stores their bytes", async () => {
    const { receipts } = await run([req("find", "assets.search", "application/json", { constraints: { query: "whistle sound", kind: "audio" } })]);
    const index = JSON.parse(await text(receipts[0]!.artifacts[0]!));
    expect(index.results[0].id).toBe("sfx-whistle");
    expect(index.results.every((r: { license: string }) => r.license === "original")).toBe(true);
    const wav = parseWav((await b.artifactBytes(index.results[0].artifactId))!);
    expect(wav.durationSec).toBeGreaterThan(0.5);
  });

  it("reports no match honestly", async () => {
    const { receipts } = await run([req("none", "assets.search", "application/json", { constraints: { query: "volcano" } })]);
    expect(JSON.parse(await text(receipts[0]!.artifacts[0]!)).results).toEqual([]);
    expect(receipts[0]!.limitations).toContain("No catalogue asset matched; nothing was invented.");
  });
});

