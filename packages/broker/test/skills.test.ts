import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SkillRegistry, parseSkillFile, SkillFormatError } from "../src/skills/registry";
import { PolicyRun, PROTOTYPE_POLICY, REGRESSION_POLICY, reviewDirectives, policyForSkills, PSTACK_COMMIT } from "../src/skills/policies";
import { sha256Hex } from "../src/digest";

const root = path.resolve(import.meta.dirname, "..");
const load = () => SkillRegistry.load(path.join(root, "skills"));

describe("skill registry (Agent Skills format)", () => {
  it("loads the eight trusted modules with typed manifests and provenance", async () => {
    const r = await load();
    expect(r.manifests.map((m) => m.id)).toEqual(["asset-prep", "browser-accessibility", "context-trimming", "design-direction", "export", "game-mechanics", "prototype", "regression-repair"]);
    for (const m of r.manifests) {
      expect(m.sourceDigest).toBe(`sha256:${sha256Hex(readFileSync(m.path, "utf8"))}`);
      expect(m.origin).toBeTruthy();
      expect(m.estimatedTokens).toBeGreaterThan(0);
    }
    expect(r.get("prototype")!.origin).toBe(`pstack@${PSTACK_COMMIT}:skills/poteto-mode/playbooks/prototype.md`);
    expect(await r.body("export")).toMatch(/^# Export/);
  });

  it("enforces the spec's name and description rules", () => {
    const fm = (name: string, desc = "Does a thing.") => `---\nname: ${name}\ndescription: ${desc}\nmetadata:\n  intentos-est-tokens: "10"\n  intentos-origin: original\n---\nbody`;
    expect(() => parseSkillFile(fm("Bad-Name"), "Bad-Name", "x")).toThrow(SkillFormatError);
    expect(() => parseSkillFile(fm("a--b"), "a--b", "x")).toThrow(/single hyphens/);
    expect(() => parseSkillFile(fm("-a"), "-a", "x")).toThrow(SkillFormatError);
    expect(() => parseSkillFile(fm("ok"), "other", "x")).toThrow(/must match its directory/);
    expect(() => parseSkillFile(fm("ok", "x".repeat(1025)), "ok", "x")).toThrow(/1-1024/);
    expect(() => parseSkillFile(`---\nname: ok\ndescription: d\nmetadata:\n  intentos-est-tokens: "10"\n---\n`, "ok", "x")).toThrow(/provenance/);
    expect(parseSkillFile(fm("ok"), "ok", "x").id).toBe("ok");
  });
});

describe("selectSkills", () => {
  it("puts mandatory checks first, then picks optional modules by marginal coverage per token", async () => {
    const r = await load();
    const s = r.select({ domain: "tournament", tags: ["palette", "mood", "alternatives", "compare", "export", "mobile"], budgetTokens: 2000 });
    expect(s.mandatory).toEqual([{ id: "browser-accessibility", reason: "browser-accessibility is a mandatory check for tournament output." }]);
    expect(s.optional).toEqual([
      { id: "prototype", reason: "Covers alternatives, compare that nothing else loaded covers, for about 420 estimated tokens.", estimatedTokens: 420 },
      { id: "design-direction", reason: "Covers palette, mood that nothing else loaded covers, for about 520 estimated tokens.", estimatedTokens: 520 },
      { id: "export", reason: "Covers export that nothing else loaded covers, for about 330 estimated tokens.", estimatedTokens: 330 },
    ]);
    expect(s.estimatedTokens).toBe(300 + 520 + 420 + 330);
    expect(s.rejected.find((x) => x.id === "game-mechanics")!.reason).toBe("game-mechanics does not apply to tournament projects.");
    expect(s.rejected.find((x) => x.id === "asset-prep")!.reason).toBe("asset-prep adds nothing the selected modules do not already cover.");
  });

  it("makes regression repair mandatory for a fix and respects the token budget", async () => {
    const r = await load();
    const s = r.select({ domain: "shop", tags: ["broken", "palette", "logs", "export"], budgetTokens: 1000 });
    expect(s.mandatory.map((m) => m.id)).toEqual(["browser-accessibility", "regression-repair"]);
    expect(s.mandatory[1]!.reason).toBe('regression-repair is mandatory because the request is tagged "broken".');
    expect(s.optional.map((o) => o.id)).toEqual(["context-trimming"]);
    expect(s.rejected.find((x) => x.id === "export")!.reason).toBe("export would add about 330 estimated tokens and exceed the 1000-token budget.");
    expect(s.rejected.find((x) => x.id === "design-direction")!.reason).toBe("design-direction would add about 520 estimated tokens and exceed the 1000-token budget.");
    expect(s.estimatedTokens).toBeLessThanOrEqual(1000);
  });

  it("loads dependencies and never drops mandatory checks to fit a tiny budget", async () => {
    const r = await load();
    const game = r.select({ domain: "game", tags: ["physics", "collision"], budgetTokens: 2000 });
    expect(game.optional.map((o) => o.id)).toEqual(["asset-prep", "game-mechanics"]);
    expect(game.optional[0]!.reason).toBe("asset-prep is loaded because game-mechanics depends on it.");
    expect(game.optional[1]!.reason).toBe("Covers physics, collision that nothing else loaded covers, for about 830 estimated tokens.");
    expect(game.estimatedTokens).toBe(350 + 480);
    const tiny = r.select({ domain: "tournament", tags: [], budgetTokens: 100 });
    expect(tiny.mandatory.map((m) => m.id)).toEqual(["browser-accessibility"]);
    expect(tiny.rejected.find((x) => x.id === "budget")!.reason).toMatch(/split the task rather than dropping a check/);
  });
});

describe("pstack-derived policies", () => {
  it("links every step to a line of the vendored MIT text at the pinned commit", () => {
    for (const p of [PROTOTYPE_POLICY, REGRESSION_POLICY]) {
      for (const s of p.steps) {
        const file = readFileSync(path.join(root, s.origin.file), "utf8").split("\n");
        expect(file[s.origin.line - 1]!.trim().length).toBeGreaterThan(0);
        expect(s.origin.url).toContain(PSTACK_COMMIT);
      }
      for (const rj of p.rejected) expect(readFileSync(path.join(root, "vendor/pstack/playbooks", rj.file), "utf8").split("\n")[rj.line - 1]).toContain(rj.excerpt);
    }
    expect(readFileSync(path.join(root, "vendor/pstack/LICENSE"), "utf8")).toMatch(/^MIT License\n\nCopyright \(c\) 2026 Lauren Tan/);
  });

  it("flags model directives, delegation and repository operations in the upstream text and none in adopted steps", () => {
    const flagged = reviewDirectives(readFileSync(path.join(root, "vendor/pstack/playbooks/bug-fix.md"), "utf8"));
    const cats = new Set(flagged.map((f) => f.category));
    expect(cats).toEqual(new Set(["delegation", "model-directive", "harness-command", "repository-operation"]));
    for (const p of [PROTOTYPE_POLICY, REGRESSION_POLICY]) for (const s of p.steps) expect(reviewDirectives(s.text)).toEqual([]);
  });

  it("selects policies from chosen skills and captures ordered evidence", () => {
    expect(policyForSkills(["regression-repair", "export"]).map((p) => p.id)).toEqual(["regression-repair"]);
    const run = new PolicyRun(REGRESSION_POLICY);
    expect(() => run.record("smallest-patch", "patch", "diff:abc")).toThrow("needs failing-check first");
    run.record("reproduce", "repro", "screenshot:save-button-dead.png");
    run.record("failing-check", "failing-check", "checks.json#save-button: expected aria-pressed=true");
    run.record("smallest-patch", "patch", "patch:sha256:1234");
    run.record("rerun", "rerun-pass", "checks.json#save-button: pass");
    expect(run.result()).toMatchObject({ complete: false, missing: ["rerun", "before-after"] });
    run.record("rerun", "adjacent-pass", "checks.json#unsave,#filters: pass");
    run.record("before-after", "before-after", "receipt:before-after");
    expect(run.result().complete).toBe(true);
    const proto = new PolicyRun(PROTOTYPE_POLICY);
    proto.record("scope-decision", "decision", "Which fixture layout reads best on a phone?");
    proto.record("references", "skip-reason", "User supplied the direction: scoreboard.");
    expect(() => proto.record("one-switch", "switch", "x")).toThrow("needs disposable-variants first");
    expect(() => proto.record("scope-decision", "patch", "x")).toThrow("does not accept patch evidence");
  });
});

