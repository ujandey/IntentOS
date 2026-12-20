import { pathToFileURL } from "node:url";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, type Browser, type Page } from "@playwright/test";
import { unzipSync } from "fflate";

export const SHOTS = mkdtempSync(join(tmpdir(), "intentos-shots-studio-"));

export async function create(page: Page, raw: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 2000 }).catch(() => undefined);
  await page.getByLabel("Describe what you want to make").fill(raw);
  await page.getByRole("button", { name: "Show me directions" }).click();
  await expect(page.getByRole("heading", { name: "Three directions with your content" })).toBeVisible({ timeout: 255_000 });
  if ((page.viewportSize()?.width ?? 1440) > 1100) await expect(page.locator(".dcard")).toHaveCount(3);
}

export function preview(page: Page) {
  return page.frameLocator('iframe[title^="Preview of"]:not(.dir-frame)');
}

export async function modelRequests(page: Page): Promise<number> {
  return Number(await page.getByTestId("model-requests").innerText());
}

export async function downloadAndExtract(page: Page, testId = "download-zip"): Promise<{ dir: string; files: string[] }> {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  const zipPath = await dl.path();
  const { readFileSync } = await import("node:fs");
  const files = unzipSync(new Uint8Array(readFileSync(zipPath)));
  const dir = mkdtempSync(join(tmpdir(), "intentos-export-"));
  for (const [name, bytes] of Object.entries(files)) {
    if (name.includes("..") || name.startsWith("/") || /[\\:]/.test(name)) throw new Error(`unsafe path ${name}`);
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), bytes);
  }
  return { dir, files: Object.keys(files) };
}

export async function openOffline(browser: Browser, dir: string) {
  const ctx = await browser.newContext({ offline: true, viewport: { width: 390, height: 844 } });
  const external: string[] = [];
  await ctx.route("**/*", (route) => {
    const u = route.request().url();
    if (u.startsWith("file:")) return route.continue();
    external.push(u);
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(pathToFileURL(join(dir, "index.html")).href);
  return { ctx, page, external, errors };
}
