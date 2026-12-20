import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { NO_WEBGL, toContact, untilPhaseLeaves, withSession, type Session } from "./harness";

const SHOTS = mkdtempSync(join(tmpdir(), "intentos-shots-practice-"));
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const clean = (s: Session) => {
  expect(s.errors).toEqual([]);
  expect(s.requests).toEqual([]);
};

describe("practice scene in system Chrome", () => {
  it("a timed swing on the seeded serve is a hit that scores, then reset clears it", async () => {
    await withSession({}, async (s) => {
      expect(await s.hook((h) => h.mode())).toBe("3d");
      const at = await toContact(s);
      expect(at.contact!.t).toBeCloseTo(2.4944, 3);
      await s.hook((h) => h.swing());
      expect((await s.hook((h) => h.state())).last.swing).toBe("hit");
      await expect.poll(() => s.page.locator("#status").textContent()).toBe("Clean hit");
      const done = await untilPhaseLeaves(s, "return");
      expect(done.last.result).toBe("in");
      expect(done.score).toMatchObject({ points: 1, rally: 1, misses: 0 });
      await s.page.waitForTimeout(80);
      await expect.poll(() => s.page.locator("#s-points").textContent()).toBe("1");
      await s.page.click("#reset");
      const r = await s.hook((h) => h.state());
      expect(r.score).toEqual({ points: 0, misses: 0, rally: 0, best: 0, serves: 0 });
      expect(r.t).toBe(0);
      await s.page.waitForTimeout(80);
      await expect.poll(() => s.page.locator("#s-points").textContent()).toBe("0");
      clean(s);
    });
  });

  it("not swinging is a miss and a late swing is reported as late", async () => {
    await withSession({}, async (s) => {
      await toContact(s, 0.2);
      await s.hook((h) => h.swing());
      expect((await s.hook((h) => h.state())).last.swing).toBe("late");
      const done = await untilPhaseLeaves(s, "incoming");
      expect(done.last.result).toBe("missed");
      expect(done.score.misses).toBe(1);
      await s.page.waitForTimeout(80);
      await expect.poll(() => s.page.locator("#s-misses").textContent()).toBe("1");
      clean(s);
    });
  });

  it("keyboard plays: Space swings on time, R resets, 2 switches camera, + raises speed", async () => {
    await withSession({}, async (s) => {
      await toContact(s);
      await s.page.locator("body").focus();
      await s.page.keyboard.press("Space");
      expect((await s.hook((h) => h.state())).last.swing).toBe("hit");
      await s.page.keyboard.press("2");
      await expect.poll(() => s.page.locator('[data-camera="side"]').getAttribute("aria-pressed")).toBe("true");
      await s.page.keyboard.press("+");
      expect((await s.hook((h) => h.state())).speed).toBe(1.25);
      await expect.poll(() => s.page.locator("#speed-value").textContent()).toBe("1.25x");
      await s.page.keyboard.press("r");
      expect((await s.hook((h) => h.state())).t).toBe(0);
      await s.page.keyboard.press("Tab");
      await expect.poll(() => s.page.locator("#swing").evaluate((el) => el === document.activeElement)).toBe(true);
      await s.page.keyboard.press("Tab");
      await s.page.keyboard.press("Enter");
      await expect.poll(() => s.page.locator('[data-camera="behind"]').getAttribute("aria-pressed")).toBe("true");
      const before = await s.hook((h) => h.swings());
      await s.page.focus("#swing");
      await s.page.keyboard.press("Space");
      await s.page.keyboard.press("Enter");
      expect(await s.hook((h) => h.swings())).toBe(before + 2);
      clean(s);
    });
  });

  it("pointer tap on the court swings", async () => {
    await withSession({}, async (s) => {
      await toContact(s);
      await s.page.mouse.click(640, 400);
      expect((await s.hook((h) => h.state())).last.swing).toBe("hit");
      clean(s);
    });
  });

  it("simultaneous resizes during a live rally keep the canvas matched to the viewport with no errors", async () => {
    await withSession({}, async (s) => {
      await s.page.waitForTimeout(1300);
      expect((await s.hook((h) => h.state())).phase).toBe("incoming");
      const sizes = [
        [360, 740],
        [1440, 900],
        [768, 1024],
        [1024, 600],
      ] as const;
      await Promise.all(sizes.map(([width, height]) => s.page.setViewportSize({ width, height })));
      for (const [width, height] of sizes) {
        await s.page.setViewportSize({ width, height });
        await s.page.waitForTimeout(60);
      }
      await s.page.waitForTimeout(150);
      const c = await s.hook((h) => h.canvasSize());
      expect([c.cssW, c.cssH]).toEqual([1024, 600]);
      expect([c.w, c.h]).toEqual([Math.round(1024 * Math.min(2, c.dpr)), Math.round(600 * Math.min(2, c.dpr))]);
      const f0 = await s.hook((h) => h.frames());
      await s.page.waitForTimeout(200);
      expect(await s.hook((h) => h.frames())).toBeGreaterThan(f0);
      expect(await s.hook((h) => h.errors())).toEqual([]);
      clean(s);
    });
  });

  it("exports a GLB that reloads with GLTFLoader with the right meshes and court bounds", async () => {
    const out = join(SHOTS, "intentos-practice-court.glb");
    let meshCount = 0;
    await withSession({}, async (s) => {
      await s.hook((h) => h.manual(true));
      expect((await s.hook((h) => h.state())).phase).toBe("serve");
      meshCount = await s.hook((h) => h.meshCount());
      const [dl] = await Promise.all([s.page.waitForEvent("download"), s.page.click("#glb")]);
      expect(dl.suggestedFilename()).toBe("intentos-practice-court.glb");
      await dl.saveAs(out);
      await expect.poll(() => s.page.locator("#status").textContent()).toContain("3D model saved");
      clean(s);
    });
    const bytes = readFileSync(out);
    expect(bytes.subarray(0, 4).toString("ascii")).toBe("glTF");
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await new Promise<{ scene: THREE.Group }>((res, rej) => new GLTFLoader().parse(ab, "", res as never, rej));
    let loaded = 0;
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) loaded++;
    });
    expect(meshCount).toBe(32);
    expect(loaded).toBe(meshCount);
    const court = gltf.scene.getObjectByName("court")!;
    expect(court).toBeTruthy();
    const size = new THREE.Box3().setFromObject(court).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(13.4, 2);
    expect(size.z).toBeCloseTo(6.10, 2);
    expect(size.y).toBeLessThan(0.001);
    const whole = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
    expect(whole.x).toBeGreaterThanOrEqual(13.4);
    expect(whole.y).toBeGreaterThan(1.5);
    expect(gltf.scene.getObjectByName("net-tape")).toBeTruthy();
    expect(gltf.scene.getObjectByName("racket-frame")).toBeTruthy();
    expect(gltf.scene.getObjectByName("shuttle-skirt")).toBeTruthy();
  });

  it("with WebGL forced off it discloses the fallback and the 2D drill still plays", async () => {
    await withSession({ launch: { args: NO_WEBGL } }, async (s) => {
      expect(await s.hook((h) => h.mode())).toBe("2d");
      await expect.poll(() => s.page.locator("#notes").textContent()).toContain("3D not available on this device, showing the 2D drill.");
      expect(await s.page.locator("#glb").isDisabled()).toBe(true);
      await toContact(s);
      await s.page.keyboard.press("Space");
      expect((await s.hook((h) => h.state())).last.swing).toBe("hit");
      const done = await untilPhaseLeaves(s, "return");
      expect(done.score.points).toBe(1);
      await s.hook((h) => h.manual(false));
      for (const width of [360, 768, 1440]) {
        await s.page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
        await s.page.waitForTimeout(250);
        await s.page.screenshot({ path: `${SHOTS}/fallback-2d-${width}.png` });
      }
      clean(s);
    });
  });

  it("when audio is blocked it keeps playing silently and says so", async () => {
    await withSession({ init: "AudioContext.prototype.resume = function () { return Promise.reject(new Error('blocked')); };" }, async (s) => {
      await toContact(s);
      await s.page.click("#swing");
      expect((await s.hook((h) => h.state())).last.swing).toBe("hit");
      await expect.poll(() => s.hook((h) => h.audioBlocked())).toBe(true);
      await expect.poll(() => s.page.locator("#notes").textContent()).toContain("Playing silently");
      clean(s);
    });
  });

  it("honours reduced motion: camera changes cut instantly and play still works", async () => {
    await withSession({ context: { reducedMotion: "reduce" } }, async (s) => {
      expect(await s.hook((h) => h.reducedMotion())).toBe(true);
      await s.page.click('[data-camera="top"]');
      expect(await s.hook((h) => h.cameraSettled())).toBe(true);
      await toContact(s);
      await s.hook((h) => h.swing());
      expect((await s.hook((h) => h.state())).last.swing).toBe("hit");
      clean(s);
    });
    await withSession({}, async (s) => {
      expect(await s.hook((h) => h.reducedMotion())).toBe(false);
      await s.page.click('[data-camera="top"]');
      expect(await s.hook((h) => h.cameraSettled())).toBe(false);
    });
  });

  it("has no serious or critical axe issues and looks right at 360, 768 and 1440", async () => {
    await withSession({ context: { bypassCSP: true } }, async (s) => {
      for (const width of [360, 768, 1440]) {
        await s.page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
        await s.page.waitForTimeout(1500);
        await s.page.screenshot({ path: `${SHOTS}/practice-${width}.png` });
      }
      await s.page.addScriptTag({ content: axeSource });
      const violations = await s.page.evaluate(async () => {
        const r = await (window as unknown as { axe: { run: (o?: unknown) => Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run();
        return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      });
      expect(violations).toEqual([]);
      const small = await s.page.evaluate(() =>
        [...document.querySelectorAll("button")]
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width < 44 || r.height < 44;
          })
          .map((b) => b.id || b.textContent),
      );
      expect(small).toEqual([]);
      clean(s);
    });
  });
});
