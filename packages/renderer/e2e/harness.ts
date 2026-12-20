import { pathToFileURL } from "node:url";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderOptions, SiteSpec } from "@intentos/contracts";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright";
import { renderSiteHTML } from "../src";

export const NONCE = "test-nonce-0123456789";

export async function withBrowser<T>(fn: (b: Browser) => Promise<T>): Promise<T> {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

export async function withPage<T>(opts: BrowserContextOptions, fn: (p: Page, errors: string[]) => Promise<T>): Promise<T> {
  return withBrowser(async (b) => {
    const ctx = await b.newContext(opts);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    return fn(page, errors);
  });
}

export function writeHtml(spec: SiteSpec, opts: Partial<RenderOptions> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "intentos-renderer-"));
  const file = join(dir, "index.html");
  writeFileSync(file, renderSiteHTML(spec, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null }, ...opts }));
  return file;
}

export interface Msg {
  source: string;
  nonce: string;
  kind: string;
  event?: { type: string; seq: number; t: number; revision: number; viewport: string; componentId?: string; outcome?: string; action?: string; targetId?: string | null };
  componentId?: string;
  label?: string;
  anchors?: { componentId: string; x: number; y: number; w: number; h: number }[];
  viewportW?: number;
  scrollH?: number;
  revision?: number;
}

export async function mountInHost(page: Page, html: string, width = 390): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "intentos-host-"));
  const host = join(dir, "host.html");
  writeFileSync(host, `<!doctype html><html><head><title>host</title></head><body style="margin:0"><iframe id="f" title="site" sandbox="allow-scripts" style="width:${width}px;height:800px;border:0"></iframe></body></html>`);
  await page.goto(pathToFileURL(host).href);
  await page.evaluate((src) => {
    const w = window as unknown as { __msgs: unknown[] };
    w.__msgs = [];
    const f = document.getElementById("f") as HTMLIFrameElement;
    window.addEventListener("message", (e) => {
      if (e.source === f.contentWindow) w.__msgs.push(e.data);
    });
    f.srcdoc = src;
  }, html);
  await page.waitForFunction(() => (window as unknown as { __msgs: { kind: string }[] }).__msgs.some((m) => m.kind === "ready"));
}

export const messages = (page: Page) => page.evaluate(() => (window as unknown as { __msgs: Msg[] }).__msgs);

export async function sendHost(page: Page, command: unknown, nonce = NONCE): Promise<void> {
  await page.evaluate(
    ([command, nonce]) => {
      const f = document.getElementById("f") as HTMLIFrameElement;
      f.contentWindow!.postMessage({ source: "intentos:host", nonce, command }, "*");
    },
    [command, nonce] as const,
  );
  await page.waitForTimeout(80);
}
