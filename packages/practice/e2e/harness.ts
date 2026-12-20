import { pathToFileURL } from "node:url";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Palette } from "@intentos/contracts";
import { chromium, type Browser, type BrowserContextOptions, type LaunchOptions, type Page } from "playwright";
import { renderPracticeHTML } from "../src";
import type { SimState } from "../src/sim";

export const PALETTE: Palette = { bg: "#E9E6DC", surface: "#FFFFFF", ink: "#191B1A", muted: "#6B6E6C", accent: "#2F6B4F", accentInk: "#FFFFFF" };
export const NO_WEBGL = ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis"];

export function writePractice(seed = 42): string {
  const dir = mkdtempSync(join(tmpdir(), "intentos-practice-"));
  const file = join(dir, "index.html");
  writeFileSync(file, renderPracticeHTML({ palette: PALETTE, title: "Club night practice", seed }));
  return file;
}

export interface Hook {
  mode(): "3d" | "2d";
  fallbackReason(): string;
  state(): SimState;
  manual(on: boolean): void;
  seed(seed: number): void;
  advance(seconds: number): number;
  advanceUntil(t: number): number;
  swing(): void;
  swings(): number;
  reset(): void;
  frames(): number;
  errors(): string[];
  meshCount(): number;
  cameraSettled(): boolean;
  reducedMotion(): boolean;
  canvasSize(): { cssW: number; cssH: number; w: number; h: number; dpr: number };
  audioBlocked(): boolean;
}

export interface Session {
  page: Page;
  errors: string[];
  requests: string[];
  hook<T>(fn: (h: Hook) => T): Promise<T>;
}

export async function withSession<T>(opts: { context?: BrowserContextOptions; launch?: LaunchOptions; query?: string; file?: string; init?: string }, fn: (s: Session) => Promise<T>): Promise<T> {
  const browser: Browser = await chromium.launch({ channel: "chrome", headless: true, ...opts.launch });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts.context });
    const requests: string[] = [];
    await ctx.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("file://")) return route.continue();
      requests.push(url);
      return route.abort();
    });
    if (opts.init) await ctx.addInitScript(opts.init);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const file = opts.file ?? writePractice();
    await page.goto(pathToFileURL(file).href + (opts.query ?? "?test"));
    await page.waitForFunction(() => "__practice" in window, null, { timeout: 10_000 });
    const hook = <R>(f: (h: Hook) => R) => page.evaluate(`(${f.toString()})(window.__practice)`) as Promise<R>;
    return await fn({ page, errors, requests, hook });
  } finally {
    await browser.close();
  }
}

export async function toContact(s: Session, offset = 0): Promise<SimState> {
  await s.hook((h) => {
    h.manual(true);
    let guard = 0;
    while (h.state().phase !== "incoming" && guard++ < 2000) h.advance(1 / 240);
  });
  const contact = await s.hook((h) => h.state().contact!.t);
  await s.page.evaluate(`window.__practice.advanceUntil(${contact + offset})`);
  return s.hook((h) => h.state());
}

export async function untilPhaseLeaves(s: Session, phase: string): Promise<SimState> {
  return s.page.evaluate(`(() => { const h = window.__practice; let g = 0; while (h.state().phase === ${JSON.stringify(phase)} && g++ < 4000) h.advance(1 / 240); return h.state(); })()`) as Promise<SimState>;
}
