import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { create, downloadAndExtract, openOffline, preview, SHOTS } from "./helpers";

const TOURNAMENT = "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple";
const DATA = process.env.INTENTOS_E2E_DATA!;
const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/ui");
const BASE = "http://127.0.0.1:5311";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walk(f) : [f];
  });
}

async function sessionToken(page: Page): Promise<string> {
  const c = (await page.context().cookies()).find((x) => x.name === "intentos_session");
  expect(c?.value.length).toBeGreaterThan(20);
  return c!.value;
}

async function useDirection(page: Page, n = 0) {
  await page.getByRole("button", { name: "Use this direction" }).nth(n).click();
  await expect(page.getByTestId("model-requests")).toBeVisible();
  await expect(page.getByText(/Ready · saved|Needs a look · saved/)).toBeVisible();
}

async function narrow(browser: Browser) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 360, height: 780 }, acceptDownloads: true });
  return { ctx, page: await ctx.newPage() };
}

test("Ollama absent: manual creation, editing and export end to end, no token in ZIP or UI assets", async ({ page, browser, request }) => {
  const st = await (await request.get("/api/status")).json();
  expect(st.ollama.reachable).toBe(false);
  expect(st.ollama.error).toContain("127.0.0.1:5319");
  expect(st.mode).toBe("manual");

  await page.goto("/");
  await expect(page.getByRole("button", { name: "Manual mode" })).toBeVisible();
  await page.getByRole("button", { name: "Manual mode" }).click();
  await expect(page.getByText(/Ollama is not running on this computer/)).toBeVisible();
  await page.getByRole("region", { name: "Model details" }).getByRole("button", { name: "Close" }).click();
  await expect(page.getByText(/No local model is running/)).toBeVisible();

  await create(page, TOURNAMENT);
  await expect(page.getByText("Read with rules (manual mode, no model)")).toBeVisible();
  await useDirection(page);
  await page.locator("summary", { hasText: "Words and items" }).click();
  const title = page.getByLabel("Title", { exact: true });
  await title.fill("Offline Smash Open");
  await title.press("Enter");
  await expect(preview(page).getByRole("heading", { name: /Offline Smash Open/i }).first()).toBeVisible();
  const spacing = page.getByRole("slider", { name: "Spacing" });
  await spacing.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/· saved/)).toBeVisible();
  await expect(page.getByTestId("model-requests")).toHaveText("0");

  const { dir, files } = await downloadAndExtract(page);
  expect(files).toContain("index.html");
  expect(JSON.parse(readFileSync(join(dir, "site.json"), "utf8")).title).toBe("Offline Smash Open");
  expect(JSON.parse(readFileSync(join(dir, "receipt.json"), "utf8")).modelRequests).toBe(0);
  const off = await openOffline(browser, dir);
  const save = off.page.locator('[data-cid="action:save-match:m4"]');
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  expect(off.external).toEqual([]);
  expect(off.errors).toEqual([]);
  await off.ctx.close();

  const token = await sessionToken(page);
  for (const f of files) expect(readFileSync(join(dir, f)).includes(token), `ZIP ${f}`).toBe(false);
  const built = walk(DIST);
  expect(built.length).toBeGreaterThan(2);
  for (const f of built) {
    const b = readFileSync(f);
    expect(b.includes(token), `dist ${f}`).toBe(false);
    expect(b.includes("test-token-123"), `dist ${f}`).toBe(false);
    expect(/intentos_session=[A-Za-z0-9_-]{8,}/.test(b.toString("latin1")), `dist ${f}`).toBe(false);
  }
  const html = await (await request.get("/")).text();
  expect(html.includes(token)).toBe(false);
  for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) expect((await (await request.get(m[1]!)).text()).includes(token), m[1]).toBe(false);
  for (const f of walk(DATA)) expect(readFileSync(f).includes(token), `data ${f}`).toBe(false);
});

test("a broken save button fails interaction verification; fixing it shows a new pass", async ({ page }) => {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const w = window as unknown as { __dropActions: boolean };
    w.__dropActions = true;
    window.addEventListener(
      "message",
      (e) => {
        const d = e.data as { source?: string; kind?: string; event?: { type?: string } } | null;
        if (w.__dropActions && d && d.source === "intentos:runtime" && d.kind === "event" && d.event?.type === "action") e.stopImmediatePropagation();
      },
      true,
    );
  });
  await create(page, TOURNAMENT);
  await useDirection(page);
  await page.getByRole("button", { name: "Test", exact: true }).click();
  await preview(page).locator('[data-cid="action:save-match:m4"]').click();
  await expect(page.getByText(/Not yet\./)).toBeVisible();
  await expect(page.locator(".result.fail")).toContainText(/Not completed yet \(0 actions/);
  await page.locator("summary", { hasText: "Checks" }).click();
  const row = page.locator(".checks li", { hasText: "You tried the main action" });
  await expect(row.locator(".st")).toHaveText("fail");
  await expect(page.getByText("Needs a look · saved")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-broken-save.png` });

  await page.evaluate(() => ((window as unknown as { __dropActions: boolean }).__dropActions = false));
  await page.getByRole("button", { name: "Test", exact: true }).click();
  await preview(page).locator('[data-cid="action:save-match:m4"]').click();
  await expect(page.getByText(/It works\./)).toBeVisible();
  await expect(row.locator(".st")).toHaveText("pass");
});

test("context inspector, user record, why this order and the Playtest link at 1440", async ({ page }) => {
  await create(page, TOURNAMENT);
  await expect(page.getByTestId("why-order")).toBeVisible();
  await page.getByTestId("why-order").locator("summary").click();
  await expect(page.getByText(/Ordering by your taste starts after 2 comparisons; you have made 0/)).toBeVisible();
  await useDirection(page, 1);

  await page.getByRole("button", { name: "Compare" }).click();
  await page.getByTestId("why-order").locator("summary").click();
  await expect(page.getByTestId("why-order")).toContainText(/Ordered by \d+ comparisons you made: you leaned toward/);
  await expect(page.locator(".dcard").first()).toContainText("Your pick");
  await expect(page.locator(".dcard").first().getByRole("button", { name: "In use" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-why-order.png` });
  await page.getByRole("button", { name: "Compare" }).click();

  const side = page.locator(".side-col");
  await side.locator("summary", { hasText: "How this was built" }).click();
  const ctx = page.getByTestId("context-inspector");
  await expect(ctx).toContainText(/Skills loaded: \d+ of \d+ available/);
  await expect(ctx).toContainText("browser-accessibility");
  await expect(ctx).toContainText("estimate: UTF-8 bytes / 4, not a provider count");
  await expect(ctx).toContainText(/the digest matches/);
  const raw = Number((await page.getByTestId("ctx-raw").innerText()).split(" ")[0]);
  const supplied = Number((await page.getByTestId("ctx-supplied").innerText()).split(" ")[0]);
  expect(raw).toBeGreaterThan(supplied);
  await ctx.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/1440-context-inspector.png` });
  await side.locator("summary", { hasText: "How this was built" }).click();

  await side.locator("summary", { hasText: "Real user record" }).click();
  const rec = page.locator(".user-record");
  await expect(rec.getByText("Do not include names, phone numbers or anything else that identifies them.")).toBeVisible();
  for (const l of ["What they asked for, in their words", "Their feedback after trying it", "What you changed because of it"]) {
    await expect(rec.getByLabel(l)).toHaveValue("");
    await expect(rec.getByLabel(l)).toBeDisabled();
  }
  await expect(rec.getByLabel("They agreed to have their feedback written down here")).not.toBeChecked();
  await expect(rec.getByLabel("Include in export as USER_RECORD.md")).toBeDisabled();
  await rec.getByLabel("They agreed to have their feedback written down here").check();
  await rec.getByLabel("What they asked for, in their words").fill("A fixtures page I can open on my phone");
  await rec.getByLabel("Their feedback after trying it").fill("The save button was hard to spot");
  await rec.getByLabel("What you changed because of it").fill("Turned motion off and kept the label visible");
  await rec.getByLabel("Include in export as USER_RECORD.md").check();
  await rec.getByRole("button", { name: "Save record" }).click();
  await expect(rec.getByText("Saved on this device.")).toBeVisible();
  await rec.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/1440-user-record.png` });
  const { dir, files } = await downloadAndExtract(page);
  expect(files).toContain("USER_RECORD.md");
  const md = readFileSync(join(dir, "USER_RECORD.md"), "utf8");
  expect(md).toContain("The save button was hard to spot");
  expect(md).toMatch(/not an endorsement/);

  await page.getByRole("button", { name: "Can someone try this?" }).click();
  const link = page.getByRole("link", { name: "Open the Playtest host" });
  await expect(link).toHaveAttribute("href", "https://intentos.piyushnitagartala.workers.dev/playtest/");
  await expect(page.getByText("Upload this file there to run a 30-minute test on phones.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-share-playtest.png` });
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
});

test("recorded run is read-only and labelled, at 1440 and 360", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 2000 }).catch(() => undefined);
  await page.getByRole("button", { name: "Open the recorded run" }).click();
  await expect(page.locator(".tag", { hasText: "Recorded run" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(JSON.parse(readFileSync(resolve(DIST, "../../examples/recorded-run/site.json"), "utf8")).title);
  await expect(page.getByText(/All \d+ files match the hashes saved when it was recorded/)).toBeVisible();
  await expect(page.getByText(/in manual mode by/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Use this direction" })).toHaveCount(0);
  await expect(page.frameLocator('iframe[title^="Recorded preview of"]').locator("h1")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/1440-recorded-run.png` });
  await page.getByRole("button", { name: "Back to the studio" }).click();
  await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();

  const { ctx, page: p } = await narrow(browser);
  await p.goto("/");
  await p.getByRole("button", { name: "Open the recorded run" }).click();
  await expect(p.getByText(/All \d+ files match/)).toBeVisible();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await p.screenshot({ path: `${SHOTS}/360-recorded-run.png`, fullPage: true });
  await ctx.close();
});

test("new panels at 360", async ({ browser }) => {
  const { ctx, page } = await narrow(browser);
  await create(page, TOURNAMENT);
  await page.getByRole("button", { name: "Use this direction" }).click();
  await expect(page.getByTestId("model-requests")).toBeVisible();
  const side = page.locator(".side-col");
  await side.locator("summary", { hasText: "How this was built" }).click();
  const ins = page.getByTestId("context-inspector");
  await expect(ins).toContainText(/the digest matches/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await ins.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/360-context-inspector.png` });
  await side.locator("summary", { hasText: "Real user record" }).click();
  const rec = page.locator(".user-record");
  await rec.getByLabel("They agreed to have their feedback written down here").check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await rec.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/360-user-record.png` });
  await page.getByRole("button", { name: "Can someone try this?" }).click();
  await expect(page.getByRole("link", { name: "Open the Playtest host" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/360-share-playtest.png` });
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Compare" }).click();
  await page.getByTestId("why-order").locator("summary").click();
  await expect(page.getByTestId("why-order")).toContainText(/Ordered by \d+ comparisons/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: `${SHOTS}/360-why-order.png` });
  await ctx.close();
});

test("malformed project files are reported without crashing and can be restored", async ({ page, request, browser }) => {
  await page.goto("/");
  const list = await (await page.request.get("/api/projects")).json();
  const victim = list.projects.find((p: { state: string }) => p.state === "ready" || p.state === "needs-review");
  expect(victim).toBeTruthy();
  writeFileSync(join(DATA, "projects", victim.id, "project.json"), "{ half a file");
  const orphan = randomUUID();
  mkdirSync(join(DATA, "projects", orphan));
  writeFileSync(join(DATA, "projects", orphan, "project.json"), JSON.stringify({ schema: 1, id: orphan, version: "x" }));
  await page.evaluate((id) => localStorage.setItem("intentos:last-project", id), victim.id);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.reload();
  await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
  await expect(page.getByText("The project you had open last is damaged, so it was not opened. See the list above.")).toBeVisible();
  const notice = page.getByRole("alert").filter({ hasText: "saved projects could not be opened" });
  await expect(notice).toContainText(victim.id.slice(0, 8));
  await expect(notice).toContainText(orphan.slice(0, 8));
  await expect(notice).toContainText("No earlier version could be read either");
  await expect(notice).toContainText(`Project ${victim.id.slice(0, 8)}: not valid JSON`);
  await page.screenshot({ path: `${SHOTS}/1440-damaged-projects.png` });

  const { ctx, page: p } = await narrow(browser);
  await p.goto("/");
  await expect(p.getByText(/saved projects could not be opened/)).toBeVisible();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await p.screenshot({ path: `${SHOTS}/360-damaged-projects.png` });
  await ctx.close();

  await notice.getByRole("button", { name: "Restore last good version" }).click();
  await expect(page.getByTestId("model-requests")).toBeVisible();
  await expect(page.getByText(/One saved project could not be opened/)).toHaveCount(0);
  expect(errors).toEqual([]);
  expect((await page.request.get(`/api/projects/${victim.id}`)).status()).toBe(200);
  rmSync(join(DATA, "projects", orphan), { recursive: true, force: true });
});
