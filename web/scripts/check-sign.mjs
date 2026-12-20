// Drives sign input in real Chrome with a fake camera.
// Usage: BASE_URL=http://localhost:5391 [SIGN_VIDEO=/path/to/clip.y4m] node web/scripts/check-sign.mjs
// With SIGN_VIDEO, the clip is the camera and the script reports what the panel reads and types.
// Without it, Chrome's synthetic test pattern is the camera (no hands), which checks the plumbing only.
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:5391";
const VIDEO = process.env.SIGN_VIDEO;
const SHOT = process.env.SHOT ?? "/tmp/intentos-sign";
const assert = (ok, msg) => {
  if (!ok) throw new Error(`FAILED: ${msg}`);
  console.log(`ok - ${msg}`);
};

const browser = await chromium.launch({
  headless: false,
  channel: "chrome",
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    ...(VIDEO ? [`--use-file-for-fake-video-capture=${VIDEO}`] : []),
  ],
});

// Record every stream the page opens so the script can check the tracks are stopped.
const trackStreams = () => {
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.__streams = [];
  navigator.mediaDevices.getUserMedia = async (c) => {
    if (window.__deny) throw new DOMException("denied", "NotAllowedError");
    const s = await real(c);
    window.__streams.push(s);
    return s;
  };
};
const liveTracks = (page) => page.evaluate(() => window.__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length);

async function open(context, { width = 1280, height = 860 } = {}) {
  const page = await context.newPage();
  await page.setViewportSize({ width, height });
  await page.addInitScript(trackStreams);
  await page.goto(BASE);
  const name = page.getByLabel("Your name");
  if (await name.isVisible().catch(() => false)) {
    await name.fill("Tester");
    await page.getByRole("button", { name: /start|continue|enter|go/i }).first().click();
  }
  await page.locator("#transcript").waitFor();
  return page;
}

const errors = [];
const context = await browser.newContext({ permissions: ["camera"] });
try {
  const page = await open(context);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  const toggle = page.getByRole("button", { name: /^Sign to type/ });
  assert((await liveTracks(page)) === 0, "no camera before the panel is used");
  await toggle.click();
  const panel = page.locator("#sign-panel");
  await panel.waitFor();
  assert((await toggle.getAttribute("aria-expanded")) === "true", "Sign button opens the panel");
  assert((await liveTracks(page)) === 0, "opening the panel does not start the camera");
  assert(await panel.getByText("Video stays on this device").isVisible(), "privacy note is shown before the camera starts");

  const t0 = Date.now();
  await panel.getByRole("button", { name: "Turn on camera" }).click();
  await page.waitForFunction(() => {
    const v = document.querySelector("#sign-panel video");
    return v && v.readyState >= 2 && v.videoWidth > 0;
  }, null, { timeout: 15000 });
  assert((await liveTracks(page)) === 1, "camera starts after the click");
  const dims = await page.evaluate(() => {
    const v = document.querySelector("#sign-panel video");
    return `${v.videoWidth}x${v.videoHeight}`;
  });
  console.log(`  camera frame ${dims}`);

  await page.waitForFunction(() => /^(?!Loading)/.test(document.querySelector(".sign-hint")?.textContent ?? "Loading"), null, { timeout: 90000 });
  const hint = await panel.locator(".sign-hint").textContent();
  assert(!(await panel.locator('[role="alert"]').count()), `model loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s, hint: "${hint}"`);
  await page.screenshot({ path: `${SHOT}-desktop.png` });

  if (VIDEO) {
    await panel.getByRole("radio", { name: "1–9" }).click();
    const seen = [];
    const until = Date.now() + 31000;
    while (Date.now() < until) {
      const g = await panel.locator(".sign-glyph").textContent();
      const c = await panel.locator(".sign-conf").textContent();
      if (g && g !== "·" && seen.at(-1)?.[0] !== g) seen.push([g, c]);
      else if (g && g !== "·") seen.at(-1)[1] += ` ${c}`;
      await page.waitForTimeout(100);
    }
    const typed = await panel.locator(".sign-text").textContent();
    console.log(`  glyph sequence (sign: confidence samples):\n${seen.map(([g, c]) => `    ${g}: ${c}`).join("\n")}`);
    console.log(`  typed: "${typed}"`);
    await page.screenshot({ path: `${SHOT}-reading.png` });
    if (!(await panel.locator(".sign-text[data-empty]").count())) {
      await panel.getByRole("button", { name: "Use this text" }).click();
      const value = await page.locator("#transcript").inputValue();
      assert(value.length > 0 && !(await panel.isVisible()), `Use this text fills the transcript: "${value}"`);
      await toggle.click();
      await panel.getByRole("button", { name: "Turn on camera" }).click();
      await page.waitForFunction(() => document.querySelector("#sign-panel video")?.readyState >= 2);
    }
  }

  // Hiding the tab stops the camera. (Playwright windows stay visible, so the hide is simulated.)
  const setHidden = (hidden) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await setHidden(true);
  await page.waitForFunction(() => window.__streams.flatMap((s) => s.getTracks()).every((t) => t.readyState === "ended"), null, { timeout: 5000 });
  assert(true, "camera tracks stop when the tab is hidden");
  await setHidden(false);
  await panel.getByText("turned off while this tab was hidden").waitFor();
  await panel.getByRole("button", { name: "Try again" }).click();
  await page.waitForFunction(() => document.querySelector("#sign-panel video")?.readyState >= 2);
  assert((await liveTracks(page)) === 1, "camera can be resumed");

  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  assert((await liveTracks(page)) === 0, "Escape closes the panel and stops every camera track");
  assert(await toggle.evaluate((el) => el === document.activeElement), "focus returns to the Sign button");

  // Denied permission.
  await page.evaluate(() => (window.__deny = true));
  await toggle.click();
  await panel.getByRole("button", { name: "Turn on camera" }).click();
  await panel.getByText("Camera access was blocked").waitFor();
  assert(true, "denied camera shows a clear message");
  await page.keyboard.press("Escape");

  // Model download failure, in a fresh page so nothing is cached in memory.
  const broken = await open(context);
  await broken.route("**/sign/isl-mlp.bin", (r) => r.abort());
  await broken.getByRole("button", { name: /^Sign to type/ }).click();
  await broken.locator("#sign-panel").getByText("The sign model could not load").waitFor({ timeout: 60000 });
  assert(true, "model load failure shows a message with Retry");
  await broken.close();

  // Phone width.
  const phone = await open(context, { width: 360, height: 740 });
  await phone.getByRole("button", { name: /^Sign to type/ }).click();
  await phone.locator("#sign-panel").getByRole("button", { name: "Turn on camera" }).click();
  await phone.waitForFunction(() => /^(?!Loading)/.test(document.querySelector(".sign-hint")?.textContent ?? "Loading"), null, { timeout: 90000 });
  await phone.waitForTimeout(600); // let the open animation finish before the screenshot
  const box = await phone.locator("#sign-panel").boundingBox();
  assert(box && box.y >= 0, `panel fits on a 360x740 screen (top at ${Math.round(box?.y ?? -1)} px, ${Math.round(box?.height ?? 0)} px tall)`);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 0, `no horizontal overflow at 360 px (${overflow})`);
  await phone.screenshot({ path: `${SHOT}-360.png` });
  await phone.close();

  assert(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  console.log(`screenshots: ${SHOT}-*.png`);
} finally {
  await browser.close();
}
