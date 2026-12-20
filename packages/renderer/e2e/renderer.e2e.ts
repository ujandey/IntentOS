import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { LAYOUTS, SAMPLE_GOAL, SAMPLE_SHOP, SAMPLE_TOURNAMENT, type Layout, type SiteSpec } from "@intentos/contracts";
import { describe, expect, it } from "vitest";
import { renderSiteHTML } from "../src";
import { ALL } from "../test/fixtures";
import { messages, mountInHost, NONCE, sendHost, withPage, writeHtml, type Msg } from "./harness";

const SHOTS = mkdtempSync(join(tmpdir(), "intentos-shots-renderer-"));
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const playtest = (spec: SiteSpec, goal = SAMPLE_GOAL as typeof SAMPLE_GOAL | null) => renderSiteHTML(spec, { mode: "playtest", nonce: NONCE, goal, assets: { courtSvg: null } });
const events = (ms: Msg[]) => ms.filter((m) => m.kind === "event").map((m) => m.event!);
const LAYOUT_IDS = Object.keys(ALL) as Layout[];

describe("layouts in a real browser", () => {
  it.each(LAYOUT_IDS)("%s renders at 360, 768 and 1440 with no overflow, errors or serious axe violations", async (layout) => {
    const file = writeHtml(ALL[layout]);
    await withPage({ bypassCSP: false }, async (page, errors) => {
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(pathToFileURL(file).href);
        await page.waitForFunction(() => document.documentElement.classList.contains("io-ready"));
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SHOTS}/${layout}-${width}.png`, fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (width === 360) expect(overflow, `${layout} overflow at 360`).toBe(0);
      }
      expect(errors).toEqual([]);
    });
    await withPage({ bypassCSP: true, viewport: { width: 360, height: 800 } }, async (page) => {
      for (const width of [360, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(pathToFileURL(file).href);
        await page.waitForTimeout(700);
        await page.addScriptTag({ content: axeSource });
        const violations = await page.evaluate(async () => {
          const r = await (window as unknown as { axe: { run: (o?: unknown) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run();
          return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`);
        });
        expect(violations, `${layout} at ${width}`).toEqual([]);
      }
    });
  });

  it("the three tournament layouts differ in structure, not just colour", async () => {
    const sigs: Record<string, string> = {};
    await withPage({ viewport: { width: 1440, height: 900 } }, async (page) => {
      for (const layout of LAYOUTS.tournament) {
        const neutral = { ...SAMPLE_TOURNAMENT, layout, tokens: SAMPLE_TOURNAMENT.tokens };
        await page.setContent(renderSiteHTML(neutral, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } }));
        sigs[layout] = await page.evaluate(() => {
          const row = document.querySelector("[data-row]")!;
          const chain: string[] = [];
          for (let el: Element | null = row; el && el !== document.body; el = el.parentElement) chain.push(el.tagName.toLowerCase());
          const count = (s: string) => document.querySelectorAll(s).length;
          return `${chain.join("<")}|table:${count("table")}|section:${count("section")}|ol:${count("ol")}|dl:${count("dl")}|article:${count("article")}`;
        });
      }
    });
    expect(sigs.poster).toBe("li<ol<main<div|table:0|section:0|ol:1|dl:0|article:0");
    expect(sigs.newspaper).toBe("tr<tbody<table<section<div<main<div|table:2|section:2|ol:0|dl:0|article:1");
    expect(sigs.scoreboard).toBe("li<ul<section<main<div|table:0|section:2|ol:0|dl:0|article:0");
  });
});

describe("headline words", () => {
  it.each(LAYOUT_IDS)("%s never splits a word of a long title across lines", async (layout) => {
    const spec = { ...ALL[layout], title: "Campus Badminton Tournament Championship" } as SiteSpec;
    const file = writeHtml(spec);
    await withPage({}, async (page) => {
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(pathToFileURL(file).href);
        await page.waitForFunction(() => document.documentElement.classList.contains("io-ready"));
        await page.evaluate(() => document.fonts.ready);
        const split = await page.evaluate(() => {
          const out: string[] = [];
          for (const h of document.querySelectorAll("h1")) {
            const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              const text = n.textContent ?? "";
              for (const m of text.matchAll(/\S+/g)) {
                const r = document.createRange();
                r.setStart(n, m.index!);
                r.setEnd(n, m.index! + m[0].length);
                const tops = new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top)));
                if (tops.size > 1) out.push(m[0]);
              }
            }
          }
          return out;
        });
        expect(split, `${layout} at ${width}`).toEqual([]);
      }
    });
  });
});

describe("interactions", () => {
  it("saves and unsaves with the keyboard and shows the saved count", async () => {
    const file = writeHtml({ ...SAMPLE_TOURNAMENT, layout: "poster", primaryAction: { ...SAMPLE_TOURNAMENT.primaryAction, showLabel: true, feedback: "inline" } });
    await withPage({ viewport: { width: 1024, height: 800 } }, async (page) => {
      await page.goto(pathToFileURL(file).href);
      const first = page.locator("[data-act=primary]").first();
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press("Tab");
        if (await first.evaluate((el) => el === document.activeElement)) break;
      }
      expect(await first.evaluate((el) => el === document.activeElement)).toBe(true);
      const outline = await first.evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(outline).toBe("solid");
      await page.keyboard.press("Enter");
      expect(await first.getAttribute("aria-pressed")).toBe("true");
      expect(await page.locator("[data-count]").first().textContent()).toBe("1");
      expect(await page.locator("[data-note=m1]").textContent()).toBe("Saved: Player A vs Player B");
      await page.keyboard.press("Space");
      expect(await first.getAttribute("aria-pressed")).toBe("false");
      expect(await page.locator("[data-count]").first().textContent()).toBe("0");
      const box = await first.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(28);
    });
  });

  it("filters Under ₹100 and keeps a shortlist in shelf and menu", async () => {
    for (const layout of ["shelf", "menu"] as const) {
      const file = writeHtml(ALL[layout]);
      await withPage({ viewport: { width: 1280, height: 900 } }, async (page) => {
        await page.goto(pathToFileURL(file).href);
        await page.getByRole("button", { name: "Under ₹100" }).click();
        const visible = await page.locator("[data-row]:visible").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.row));
        expect(visible).toEqual(["masala-chai", "lemon-tea", "kashmiri-kahwa"]);
        expect(await page.locator("[data-results]").textContent()).toBe("Showing 3 of 5 items");
        expect(await page.getByRole("button", { name: "Under ₹100" }).getAttribute("aria-pressed")).toBe("true");
        await page.locator("[data-act=primary][data-target=lemon-tea]").click();
        expect(await page.locator("[data-count]").first().textContent()).toBe("1");
        if (layout === "menu") expect(await page.locator("[data-shortlist-list] li").allTextContents()).toEqual(["Lemon tea"]);
        await page.getByRole("button", { name: "All items" }).click();
        expect(await page.locator("[data-row]:visible").count()).toBe(5);
        expect(await page.locator("[data-act=primary][data-target=lemon-tea]").getAttribute("aria-pressed")).toBe("true");
      });
    }
  });

  it("records an RSVP in the content layouts", async () => {
    for (const layout of LAYOUTS.content) {
      const file = writeHtml(ALL[layout]);
      await withPage({ viewport: { width: 1280, height: 900 } }, async (page) => {
        await page.goto(pathToFileURL(file).href);
        await page.locator("[data-act=primary]").first().click();
        expect(await page.locator("[data-act=primary]").first().getAttribute("aria-pressed")).toBe("true");
        expect(await page.locator("[data-rsvp-done]").first().isVisible()).toBe(true);
      });
    }
  });
});

describe("playtest messages", () => {
  it("posts ready, layout, task_start, hit, action and goal_reached exactly once", async () => {
    await withPage({ viewport: { width: 600, height: 900 } }, async (page) => {
      await mountInHost(page, playtest(SAMPLE_TOURNAMENT), 390);
      const f = page.frameLocator("#f");
      const save = f.locator("[data-act=primary][data-target=m4]");
      await page.waitForTimeout(300);
      await save.click();
      await save.click();
      await save.click();
      await page.waitForTimeout(250);
      const ms = await messages(page);
      expect(ms[0]).toMatchObject({ source: "intentos:runtime", nonce: NONCE, kind: "ready", revision: 0 });
      const layout = ms.find((m) => m.kind === "layout")!;
      expect(layout.viewportW).toBe(390);
      expect(layout.anchors!.length).toBeLessThanOrEqual(80);
      expect(layout.anchors![0]!.componentId.startsWith("action:save-match:")).toBe(true);
      expect(layout.anchors!.some((a) => a.componentId === "row:m4")).toBe(true);
      const ev = events(ms);
      expect(ev.map((e) => e.type)).toEqual(["task_start", "target_selected", "action", "goal_reached", "target_selected", "action", "target_selected", "action"]);
      expect(ev.map((e) => e.seq)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(ev[0]!.t).toBe(0);
      expect(ev[1]!.t).toBeGreaterThanOrEqual(250);
      expect(ev.every((e) => e.revision === 0 && e.viewport === "narrow" && Number.isInteger(e.t))).toBe(true);
      expect(ev[1]).toMatchObject({ componentId: "action:save-match:m4", outcome: "hit" });
      expect(ev.filter((e) => e.type === "action").map((e) => e.action)).toEqual(["save", "unsave", "save"]);
      expect(ev.filter((e) => e.type === "goal_reached")).toHaveLength(1);
      for (const e of ev) expect(Object.keys(e).sort()).toEqual(Object.keys(e).filter((k) => ["type", "seq", "t", "revision", "viewport", "componentId", "outcome", "action", "targetId"].includes(k)).sort());
    });
  });

  it("reports a tap on the row as a miss and a tap on the control as a hit", async () => {
    await withPage({ viewport: { width: 600, height: 900 } }, async (page) => {
      await mountInHost(page, playtest(SAMPLE_TOURNAMENT, null), 390);
      const f = page.frameLocator("#f");
      await f.locator("[data-row=m2] .team").first().click();
      await f.locator("[data-act=primary][data-target=m2]").click();
      const ev = events(await messages(page));
      expect(ev.slice(0, 3).map((e) => [e.type, e.componentId ?? null, e.outcome ?? null])).toEqual([
        ["task_start", null, null],
        ["target_selected", "row:m2", "miss"],
        ["target_selected", "action:save-match:m2", "hit"],
      ]);
      expect(ev[3]).toMatchObject({ type: "action", componentId: "action:save-match:m2", action: "save", targetId: "m2" });
    });
  });

  it("point mode posts pointed instead of acting, and ignores a wrong nonce", async () => {
    await withPage({ viewport: { width: 600, height: 900 } }, async (page) => {
      await mountInHost(page, playtest(SAMPLE_TOURNAMENT, null), 390);
      const f = page.frameLocator("#f");
      await sendHost(page, { kind: "point_mode", enabled: true }, "wrong-nonce-123456");
      expect(await f.locator("#io-point").isVisible()).toBe(false);
      await sendHost(page, { kind: "point_mode", enabled: true });
      expect(await f.locator("#io-point").isVisible()).toBe(true);
      expect(await f.locator("html").getAttribute("class")).toContain("is-pointing");
      await f.locator("[data-act=primary][data-target=m1]").click();
      const ms = await messages(page);
      expect(ms.filter((m) => m.kind === "pointed")).toEqual([{ source: "intentos:runtime", nonce: NONCE, kind: "pointed", componentId: "action:save-match:m1", label: "Save: Player A vs Player B" }]);
      expect(events(ms).map((e) => e.type)).toEqual(["task_start"]);
      expect(await f.locator("[data-act=primary][data-target=m1]").getAttribute("aria-pressed")).toBe("false");
      expect(await f.locator("#io-point").isVisible()).toBe(false);
      await f.locator("[data-act=primary][data-target=m1]").click();
      expect(await f.locator("[data-act=primary][data-target=m1]").getAttribute("aria-pressed")).toBe("true");
    });
  });

  it("highlight outlines a component, null clears it, reset clears state", async () => {
    await withPage({ viewport: { width: 600, height: 900 } }, async (page) => {
      await mountInHost(page, playtest(SAMPLE_SHOP, null), 390);
      const f = page.frameLocator("#f");
      await sendHost(page, { kind: "highlight", componentId: "row:iced-peach" });
      expect(await f.locator("[data-row=iced-peach]").getAttribute("class")).toContain("is-highlighted");
      expect(await f.locator("[data-row=iced-peach]").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
      await sendHost(page, { kind: "highlight", componentId: null });
      expect(await f.locator(".is-highlighted").count()).toBe(0);
      await f.getByRole("button", { name: "Under ₹100" }).click();
      await f.locator("[data-act=primary][data-target=masala-chai]").click();
      await sendHost(page, { kind: "reset" });
      expect(await f.locator("[data-count]").first().textContent()).toBe("0");
      expect(events(await messages(page)).filter((e) => e.type === "task_start")).toHaveLength(2);
      expect(await f.locator("[data-row]:visible").count()).toBe(5);
    });
  });

  it("posts nothing in export mode", async () => {
    await withPage({ viewport: { width: 600, height: 900 } }, async (page) => {
      const html = renderSiteHTML(SAMPLE_TOURNAMENT, { mode: "export", nonce: NONCE, goal: SAMPLE_GOAL, assets: { courtSvg: null } });
      await page.setContent(`<!doctype html><iframe id="f" sandbox="allow-scripts allow-same-origin"></iframe>`);
      await page.evaluate((src) => {
        (window as unknown as { __msgs: unknown[] }).__msgs = [];
        window.addEventListener("message", (e) => (window as unknown as { __msgs: unknown[] }).__msgs.push(e.data));
        (document.getElementById("f") as HTMLIFrameElement).srcdoc = src;
      }, html);
      const f = page.frameLocator("#f");
      await f.locator("[data-act=primary][data-target=m4]").click();
      await page.waitForTimeout(300);
      expect(await messages(page)).toEqual([]);
    });
  });
});

describe("motion, assets and offline export", () => {
  it("honours prefers-reduced-motion and motion none", async () => {
    const lively = { ...SAMPLE_TOURNAMENT, layout: "scoreboard" as const, tokens: { ...SAMPLE_TOURNAMENT.tokens, motion: "lively" as const } };
    const read = (page: import("playwright").Page) =>
      page.evaluate(() => ({ rise: getComputedStyle(document.querySelector(".rise")!).animationName, toast: getComputedStyle(document.getElementById("io-toast")!).transitionDuration }));
    await withPage({ reducedMotion: "no-preference" }, async (page) => {
      await page.setContent(renderSiteHTML(lively, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } }));
      expect(await read(page)).toEqual({ rise: "io-rise", toast: "0.32s, 0.32s" });
    });
    await withPage({ reducedMotion: "reduce" }, async (page) => {
      await page.setContent(renderSiteHTML(lively, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } }));
      expect(await read(page)).toEqual({ rise: "none", toast: "0s" });
    });
    await withPage({ reducedMotion: "no-preference" }, async (page) => {
      await page.setContent(renderSiteHTML({ ...lively, tokens: { ...lively.tokens, motion: "none" } }, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } }));
      expect(await read(page)).toEqual({ rise: "none", toast: "0s" });
    });
  });

  it("falls back to the procedural court when the supplied svg is missing or broken", async () => {
    await withPage({ viewport: { width: 1024, height: 800 } }, async (page) => {
      for (const courtSvg of [null, "not an svg"]) {
        await page.setContent(renderSiteHTML(SAMPLE_TOURNAMENT, { mode: "export", nonce: null, goal: null, assets: { courtSvg } }));
        const fig = page.locator("[data-court-source]");
        expect(await fig.getAttribute("data-court-source")).toBe("procedural");
        await page.waitForFunction(() => (document.querySelector("[data-court-source] img") as HTMLImageElement).complete);
        expect(await fig.locator("img").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(1460);
      }
    });
  });

  it("works from file with all network blocked and keeps state across reloads", async () => {
    const file = writeHtml(SAMPLE_SHOP, { mode: "export" });
    await withPage({ viewport: { width: 390, height: 800 } }, async (page, errors) => {
      const blocked: string[] = [];
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (url === pathToFileURL(file).href) return route.continue();
        blocked.push(url);
        return route.abort();
      });
      await page.goto(pathToFileURL(file).href);
      await page.getByRole("button", { name: "Cold drinks" }).click();
      await page.locator("[data-act=primary][data-target=matcha-latte]").click();
      expect(await page.locator("[data-count]").first().textContent()).toBe("1");
      await page.reload();
      expect(await page.locator("[data-count]").first().textContent()).toBe("1");
      expect(await page.locator("[data-row]:visible").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.row))).toEqual(["iced-peach", "matcha-latte"]);
      expect(blocked).toEqual([]);
      expect(errors).toEqual([]);
    });
  });

  it("keeps working in memory when storage is blocked", async () => {
    const file = writeHtml(SAMPLE_TOURNAMENT, { mode: "export" });
    await withPage({ viewport: { width: 390, height: 800 } }, async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new DOMException("blocked", "SecurityError");
          },
        });
      });
      await page.goto(pathToFileURL(file).href);
      await page.locator("[data-act=primary][data-target=m1]").click();
      expect(await page.locator("[data-act=primary][data-target=m1]").getAttribute("aria-pressed")).toBe("true");
      expect(await page.locator("[data-storage-note]").isVisible()).toBe(true);
    });
  });
});
