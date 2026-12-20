import { describe, expect, it } from "vitest";
import {
  applyPatch,
  parsePlaytestFile,
  PLAYTEST_FILE_FORMAT,
  digestSpec,
  goalMet,
  INITIAL_STATE,
  parseSiteSpec,
  reduce,
  replay,
  SAMPLE_GOAL,
  SAMPLE_SHOP,
  SAMPLE_TOURNAMENT,
  TaskEventSchema,
  visibleItemIds,
} from "../src";

describe("SiteSpec", () => {
  it("accepts both samples", () => {
    expect(parseSiteSpec(SAMPLE_TOURNAMENT).ok).toBe(true);
    expect(parseSiteSpec(SAMPLE_SHOP).ok).toBe(true);
  });

  it("rejects a layout from another domain and unknown keys", () => {
    const r = parseSiteSpec({ ...SAMPLE_TOURNAMENT, layout: "shelf" });
    expect(r.ok).toBe(false);
    expect(parseSiteSpec({ ...SAMPLE_TOURNAMENT, script: "alert(1)" }).ok).toBe(false);
  });

  it("digests stably regardless of key order", async () => {
    const reordered = Object.fromEntries(Object.entries(SAMPLE_TOURNAMENT).reverse()) as typeof SAMPLE_TOURNAMENT;
    expect(await digestSpec(reordered)).toBe(await digestSpec(SAMPLE_TOURNAMENT));
  });
});

describe("reducer", () => {
  it("saves the goal fixture and meets the goal", () => {
    const r = reduce(SAMPLE_TOURNAMENT, INITIAL_STATE, { type: "save", targetId: "m4" });
    expect(r.ok && r.state.saved).toEqual(["m4"]);
    expect(r.ok && goalMet(SAMPLE_GOAL, r.state)).toBe(true);
  });

  it("rejects unknown targets and actions from another domain", () => {
    expect(reduce(SAMPLE_TOURNAMENT, INITIAL_STATE, { type: "save", targetId: "m99" }).ok).toBe(false);
    expect(reduce(SAMPLE_TOURNAMENT, INITIAL_STATE, { type: "shortlist_add", targetId: "m1" }).ok).toBe(false);
  });

  it("replays and counts rejected actions", () => {
    const r = replay(SAMPLE_TOURNAMENT, [
      { type: "save", targetId: "m1" },
      { type: "save", targetId: "nope" },
      { type: "unsave", targetId: "m1" },
    ]);
    expect(r).toEqual({ state: INITIAL_STATE, rejected: 1 });
  });

  it("filters shop items under 100", () => {
    const r = reduce(SAMPLE_SHOP, INITIAL_STATE, { type: "filter_set", targetId: "under-100" });
    expect(r.ok && visibleItemIds(SAMPLE_SHOP, r.state)).toEqual(["masala-chai", "lemon-tea", "kashmiri-kahwa"]);
  });
});

describe("patch", () => {
  it("applies an allowed op and bumps the revision", async () => {
    const r = await applyPatch(SAMPLE_TOURNAMENT, {
      id: "show-label",
      baseRevision: 0,
      baseDigest: await digestSpec(SAMPLE_TOURNAMENT),
      ops: [{ path: "primaryAction.showLabel", value: true }],
      rationale: "Testers could not find save.",
    });
    expect(r.ok && r.spec.primaryAction.showLabel).toBe(true);
    expect(r.ok && r.spec.revision).toBe(1);
    expect(r.ok && r.changedPaths).toEqual(["primaryAction.showLabel"]);
  });

  it("rejects stale, locked and invalid patches", async () => {
    const digest = await digestSpec(SAMPLE_TOURNAMENT);
    const stale = await applyPatch(SAMPLE_TOURNAMENT, { id: "p", baseRevision: 3, baseDigest: digest, ops: [{ path: "tokens.motion", value: "none" }], rationale: "" });
    expect(stale).toEqual({ ok: false, reason: "stale patch: base revision 3, current 0" });
    const locked = { ...SAMPLE_TOURNAMENT, locked: ["primaryAction"] };
    const l = await applyPatch(locked, { id: "p", baseRevision: 0, baseDigest: await digestSpec(locked), ops: [{ path: "primaryAction.label", value: "Keep" }], rationale: "" });
    expect(l).toEqual({ ok: false, reason: "path primaryAction.label is locked by the user" });
    const bad = await applyPatch(SAMPLE_TOURNAMENT, { id: "p", baseRevision: 0, baseDigest: digest, ops: [{ path: "primaryAction.minTargetPx", value: 500 }], rationale: "" });
    expect(bad.ok).toBe(false);
  });
});

describe("events", () => {
  it("rejects arbitrary payloads", () => {
    expect(TaskEventSchema.safeParse({ type: "action", seq: 1, t: 10, revision: 0, viewport: "narrow", componentId: "save-match:m4", action: "save", targetId: "m4" }).success).toBe(true);
    expect(TaskEventSchema.safeParse({ type: "cursor_trail", seq: 1, t: 10, revision: 0, viewport: "narrow" }).success).toBe(false);
    expect(TaskEventSchema.safeParse({ type: "feedback", seq: 1, t: 10, revision: 0, viewport: "narrow", componentId: "x", note: "a".repeat(400) }).success).toBe(false);
  });
});

describe("playtest file", () => {
  it("accepts the studio wrapper, a bare spec, and rejects a goal that does not fit", () => {
    const wrapped = parsePlaytestFile({ format: PLAYTEST_FILE_FORMAT, spec: SAMPLE_TOURNAMENT, goal: SAMPLE_GOAL });
    expect(wrapped.ok && wrapped.goal).toEqual(SAMPLE_GOAL);
    const bare = parsePlaytestFile(SAMPLE_TOURNAMENT);
    expect(bare.ok && bare.goal).toBe(null);
    expect(parsePlaytestFile({ format: PLAYTEST_FILE_FORMAT, spec: SAMPLE_TOURNAMENT, goal: { ...SAMPLE_GOAL, targetId: "nope" } })).toEqual({ ok: false, issues: ["goal: the task does not match anything on this page"] });
    expect(parsePlaytestFile({ format: PLAYTEST_FILE_FORMAT, spec: SAMPLE_SHOP, goal: SAMPLE_GOAL })).toEqual({ ok: false, issues: ["goal: the task does not match anything on this page"] });
    const bad = parsePlaytestFile({ format: "other", spec: SAMPLE_TOURNAMENT, goal: SAMPLE_GOAL });
    expect(bad.ok).toBe(false);
  });
});

