import { readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { create, downloadAndExtract, modelRequests, openOffline, preview, SHOTS } from "./helpers";

const TOURNAMENT = "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple";

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).exclude("iframe").analyze();
  const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  if (serious.length) console.log(label, JSON.stringify(serious.map((v) => ({ id: v.id, nodes: v.nodes.slice(0, 3).map((n) => n.target) })), null, 1));
  expect(serious, `${label} axe`).toEqual([]);
}

test("tournament: create, keyboard select, zero-model tweaks, undo, fix, mix, test, export offline", async ({ page, browser }) => {
  await page.goto("/");
  await axe(page, "home");
  await page.screenshot({ path: `${SHOTS}/1440-home.png` });
  await create(page, TOURNAMENT);
  await expect(page.getByLabel("Rules")).toHaveValue(/No purple/);
  await page.screenshot({ path: `${SHOTS}/1440-directions.png` });
  await axe(page, "directions");

  const use = page.getByRole("button", { name: "Use this direction" }).first();
  await page.getByLabel("Rules").focus();
  for (let i = 0; i < 40; i++) {
    if (await use.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(use).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("model-requests")).toBeVisible();
  await expect(page.getByText(/Ready · saved|Needs a look · saved/)).toBeVisible();
  const before = await modelRequests(page);

  const spacing = page.getByRole("slider", { name: "Spacing" });
  await spacing.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
  const heading = page.getByRole("slider", { name: "Heading size" });
  await heading.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(/· saved/)).toBeVisible();
  expect(await modelRequests(page)).toBe(before);
  expect(Number(await page.getByTestId("edit-count").innerText())).toBeGreaterThanOrEqual(2);
  await page.getByRole("button", { name: "Off", exact: true }).click();
  await expect(page.getByRole("button", { name: "Off", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Off", exact: true })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByRole("button", { name: "Off", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.locator("summary", { hasText: "Words and items" }).click();
  const title = page.getByLabel("Title", { exact: true });
  await title.fill("Night Smash Open");
  await title.press("Enter");
  await expect(preview(page).getByRole("heading", { name: /Night Smash Open/i }).first()).toBeVisible();
  const spacingBefore = await spacing.inputValue();
  await page.getByLabel("Tell it what to fix").fill("you ruined the spacing, undo just that");
  await page.getByRole("button", { name: "Fix", exact: true }).click();
  await expect(page.getByText("Undo spacing only. No model was used.")).toBeVisible();
  expect(await spacing.inputValue()).not.toBe(spacingBefore);
  await expect(title).toHaveValue("Night Smash Open");
  expect(await modelRequests(page)).toBe(before);

  await page.locator("summary", { hasText: "Mix and match" }).click();
  await page.getByLabel("Layout and spacing from").selectOption({ index: 0 });
  await page.getByLabel("Typeface from").selectOption({ index: 1 });
  await page.getByLabel("Colours from").selectOption({ index: 2 });
  await page.getByRole("button", { name: "Mix these" }).click();
  await expect(page.getByRole("button", { name: "News serif" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "News serif" })).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Redo" }).click();
  expect(await modelRequests(page)).toBe(before);

  await page.getByRole("button", { name: "Test", exact: true }).click();
  await expect(page.getByText(/Try it in the preview/)).toBeVisible();
  await preview(page).locator('[data-cid="action:save-match:m4"]').click();
  await expect(page.getByText(/It works\./)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-studio.png` });
  await axe(page, "studio");

  await page.getByRole("button", { name: "Can someone try this?" }).click();
  await page.getByText("Exactly what the file contains").click();
  const pub = await page.getByTestId("public-json").innerText();
  expect(pub).not.toContain("bro make");
  expect(JSON.parse(pub).goal.kind).toBe("saved");
  await page.screenshot({ path: `${SHOTS}/1440-share.png` });
  await page.getByRole("button", { name: "Close" }).click();

  const { dir, files } = await downloadAndExtract(page);
  for (const f of ["index.html", "DESIGN.md", "tokens.json", "BRIEF.json", "AGENTS.md", "TASKS.md", "BAN.md", "checks.json", "README.md", "assets/manifest.json", "NOTICES.md", "receipt.json"]) expect(files).toContain(f);
  expect(files.some((f) => f.endsWith(".svg"))).toBe(true);
  const site = JSON.parse(readFileSync(join(dir, "site.json"), "utf8"));
  expect(site.title).toBe("Night Smash Open");
  const off = await openOffline(browser, dir);
  const save = off.page.locator('[data-cid="action:save-match:m4"]');
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await off.page.reload();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  const width = await off.page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
  await off.page.screenshot({ path: `${SHOTS}/export-tournament-390.png`, fullPage: false });
  await off.page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
  const exportAxe = await new AxeBuilder({ page: off.page }).analyze();
  expect(exportAxe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id), "export axe after entrance animations").toEqual([]);
  expect(off.external).toEqual([]);
  expect(off.errors).toEqual([]);
  await off.ctx.close();
});

test("Mira Tea: shop with no badminton leftovers, filter works offline", async ({ page, browser }) => {
  await create(page, "Make a website for Mira Tea, filter under ₹100");
  await expect(page.getByRole("region",{name:"What IntentOS understood"})).not.toContainText(/badminton|fixture/i);
  await expect(page.getByText("Shop site", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use this direction" }).first().click();
  await expect(page.getByTestId("model-requests")).toBeVisible();
  await page.getByRole("button", { name: "Test", exact: true }).click();
  await preview(page).locator('[data-cid="filter:under-100"]').click();
  await expect(page.getByText(/It works\./)).toBeVisible();
  const { dir } = await downloadAndExtract(page);
  expect(readFileSync(join(dir, "index.html"), "utf8").toLowerCase()).not.toContain("badminton");
  const off = await openOffline(browser, dir);
  const all = await off.page.locator('[data-act="primary"]:visible').count();
  await off.page.locator('[data-cid="filter:under-100"]').click();
  const cheap = await off.page.locator('[data-act="primary"]:visible').count();
  expect(cheap).toBeLessThan(all);
  expect(cheap).toBeGreaterThan(0);
  const first = off.page.locator('[data-act="primary"]:visible').first();
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  expect(off.external).toEqual([]);
  await off.page.screenshot({ path: `${SHOTS}/export-shop-390.png` });
  await off.ctx.close();
});

test("unseen domain goes to the content renderer with RSVP; video is plan only", async ({ page }) => {
  await create(page, "make a site for the Riverbend Pottery Club open studio with schedule, what to bring and directions, people should rsvp");
  await expect(page.getByText("Page", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use this direction" }).nth(1).click();
  await page.getByRole("button", { name: "Test", exact: true }).click();
  await preview(page).locator('[data-act="primary"]').first().click();
  await expect(page.getByText(/It works\./)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-content.png` });

  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByLabel("Describe what you want to make").fill("make a 30 second video reel for my band");
  await page.getByRole("button", { name: "Show me directions" }).click();
  await expect(page.getByText("Plan and files only").first()).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText(/No website was made/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-plan-only.png` });
});

for (const w of [360, 768]) {
  test(`layout at ${w}px`, async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:5311", viewport: { width: w, height: w === 360 ? 780 : 1024 } });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.screenshot({ path: `${SHOTS}/${w}-home.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    await create(page, "bhai college badminton ke fixtures dikha, purple bilkul nahi, phone pe easy ho");
    await expect(page.getByRole("tab")).toHaveCount(3);
    await page.getByRole("tab").nth(1).click();
    await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");
    await page.screenshot({ path: `${SHOTS}/${w}-directions.png` });
    await page.getByRole("button", { name: "Use this direction" }).click();
    await expect(page.getByTestId("model-requests")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    await page.screenshot({ path: `${SHOTS}/${w}-studio.png` });
    await page.screenshot({ path: `${SHOTS}/${w}-studio-full.png`, fullPage: true });
  });
}
