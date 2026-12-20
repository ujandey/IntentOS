import { describe, expect, it } from "vitest";
import { buildContext, filterLog, preservedLines, TOKEN_ESTIMATE_LABEL } from "../src/context";

const failing = [
  "FAIL test/save.spec.ts > save button toggles",
  "AssertionError: expected 'false' to be 'true' // aria-pressed on #save-m4",
  "  at test/save.spec.ts:42:17",
];

describe("context budgeting", () => {
  it("keeps stable instructions first, user delta last, and failing assertions verbatim", () => {
    const noise = Array.from({ length: 400 }, (_, i) => `\u001b[32m✓\u001b[0m render frame ${i % 3}`).join("\n");
    const log = `${noise}\n${failing.join("\n")}\n${"progress 45% |\n".repeat(30)}heading font-size 48px locked by user`;
    const built = buildContext({
      stable: [{ id: "rules", text: "Never use purple. Keep 4.5:1 contrast." }],
      observations: [
        { id: "build-1", kind: "success", text: "built ok in 312 ms\n" + "x".repeat(3000), at: 1 },
        { id: "build-2", kind: "success", text: "built ok in 298 ms", at: 2 },
        { id: "old-error", kind: "error", text: "TypeError: cannot read 'fixtures'\n  at src/render.ts:10:4\nsome chatter line", at: 3 },
        { id: "test-log", kind: "log", text: log, at: 4 },
        { id: "latest-error", kind: "error", text: failing.join("\n"), at: 5 },
        { id: "newest-error", kind: "error", text: "Error: port 8787 in use", at: 6 },
      ],
      userDelta: "you ruined the spacing, undo just that",
      budgetTokens: 4000,
    });
    expect(built.order[0]).toBe("stable:rules");
    expect(built.order.at(-1)).toBe("user-delta");
    expect(built.text.endsWith("## user change\nyou ruined the spacing, undo just that")).toBe(true);
    for (const line of failing) expect(built.text).toContain(line);
    expect(built.text).toContain("heading font-size 48px locked by user");
    expect(built.text).toMatch(/1 earlier successful output compacted; retrieve with obs:sha256:[0-9a-f]{16}/);
    expect(built.text).toContain("built ok in 298 ms");
    expect(built.text).not.toContain("x".repeat(100));
    expect(built.text).toContain("at src/render.ts:10:4");
    expect(built.text).not.toContain("some chatter line");
    expect(built.text).not.toContain("\u001b[");
    const i = built.inspector;
    expect(i.suppliedBytes).toBeLessThan(i.rawBytes / 2);
    expect(i.estimatedTokens.label).toBe(TOKEN_ESTIMATE_LABEL);
    expect(i.available).toContain("obs:build-1");
    expect(i.loaded).not.toContain("obs:build-1");
    expect(i.retrievalExample).not.toBeNull();
    expect(built.store.get(i.retrievalExample!.handle)!.startsWith(i.retrievalExample!.firstLine)).toBe(true);
    expect(i.overBudget).toBe(false);
  });

  it("filters logs deterministically and preserves code, quotes, units, schemas and paths", () => {
    expect(filterLog("a\na\na\nb\n  37% |\n")).toBe("a\n  (previous line repeated 2 more times)\nb");
    const kept = preservedLines(['prose to drop', '```ts', 'const x = 1;', '```', 'user said "no purple"', 'gap 24px', '{"$schema": "x"}', 'see packages/broker/src/broker.ts:12', 'chatter'].join("\n"));
    expect(kept).toEqual(["```ts", "const x = 1;", "```", 'user said "no purple"', "gap 24px", '{"$schema": "x"}', "see packages/broker/src/broker.ts:12"]);
  });

  it("never makes a long JSON observation larger by masking it", () => {
    const spec = JSON.stringify({ title: "Riverbend Pottery Club", sections: Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, heading: `Heading ${i}`, body: "Bring an apron and old clothes." })) }, null, 2);
    const built = buildContext({ stable: [], observations: [{ id: "spec", kind: "log", text: spec, at: 1 }], userDelta: "smaller headings", budgetTokens: 8000 });
    expect(built.text).toContain("kept whole because key-line masking would not shrink it");
    expect(built.inspector.suppliedBytes).toBeLessThanOrEqual(new TextEncoder().encode(spec).byteLength + 400);
  });

  it("surfaces an overflow instead of silently truncating", () => {
    const built = buildContext({ stable: [{ id: "big", text: "rule ".repeat(2000) }], observations: [], userDelta: "go", budgetTokens: 100 });
    expect(built.inspector.overBudget).toBe(true);
    expect(built.text).toContain("rule ".repeat(2000).trim());
  });
});

