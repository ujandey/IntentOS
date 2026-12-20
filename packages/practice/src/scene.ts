import type { Palette } from "@intentos/contracts";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { COURT, FEEDER, NET_CENTRE_HEIGHT, NET_POST_HEIGHT, RACKET_X, netHeightAt, swingProgress, type SimState } from "./sim";
import { courtLines, type CameraPreset, type View } from "./view";

export const SHUTTLE_SCALE = 3;
export const RACKET_SCALE = 1.4;
const NET_DEPTH = 0.76;

function mat(color: string, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.8, metalness: 0, ...extra });
}

function named<T extends THREE.Object3D>(obj: T, name: string): T {
  obj.name = name;
  return obj;
}

function buildCourt(palette: Palette): THREE.Group {
  const g = named(new THREE.Group(), "court-group");
  const floor = named(new THREE.Mesh(new THREE.PlaneGeometry(COURT.length + 5, COURT.width + 4), mat(`#${new THREE.Color(palette.bg).lerp(new THREE.Color(palette.ink), 0.1).getHexString()}`, { roughness: 0.95 })), "floor");
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  floor.receiveShadow = true;
  g.add(floor);
  const court = named(new THREE.Mesh(new THREE.PlaneGeometry(COURT.length, COURT.width), mat(palette.accent, { roughness: 0.7 })), "court");
  court.rotation.x = -Math.PI / 2;
  court.receiveShadow = true;
  g.add(court);
  const lineMat = mat(palette.accentInk, { roughness: 0.6 });
  const lines = named(new THREE.Group(), "lines");
  courtLines().forEach((l, i) => {
    const m = named(new THREE.Mesh(new THREE.BoxGeometry(l.w, 0.003, l.h), lineMat), `line-${i}`);
    m.position.set(l.x + l.w / 2, 0.0015, l.z + l.h / 2);
    m.receiveShadow = true;
    lines.add(m);
  });
  g.add(lines);
  return g;
}

function buildNet(palette: Palette): THREE.Group {
  const g = named(new THREE.Group(), "net");
  const postMat = mat(palette.ink, { roughness: 0.4, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const post = named(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, NET_POST_HEIGHT, 12), postMat), `post-${side < 0 ? "a" : "b"}`);
    post.position.set(0, NET_POST_HEIGHT / 2, side * COURT.halfWidth);
    post.castShadow = true;
    g.add(post);
    const foot = named(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 16), postMat), `foot-${side < 0 ? "a" : "b"}`);
    foot.position.set(0, 0.025, side * COURT.halfWidth);
    g.add(foot);
  }
  const cols = 60;
  const rows = 10;
  const pts: number[] = [];
  const top = (z: number) => netHeightAt(z);
  for (let i = 0; i <= cols; i++) {
    const z = -COURT.halfWidth + (i / cols) * COURT.width;
    pts.push(0, top(z) - NET_DEPTH, z, 0, top(z), z);
  }
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i < cols; i++) {
      const z0 = -COURT.halfWidth + (i / cols) * COURT.width;
      const z1 = -COURT.halfWidth + ((i + 1) / cols) * COURT.width;
      const f = j / rows;
      pts.push(0, top(z0) - NET_DEPTH * f, z0, 0, top(z1) - NET_DEPTH * f, z1);
    }
  }
  const meshGeo = new THREE.BufferGeometry();
  meshGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.add(named(new THREE.LineSegments(meshGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(palette.ink), transparent: true, opacity: 0.55 })), "net-mesh"));
  const panelGeo = new THREE.PlaneGeometry(COURT.width, NET_DEPTH);
  const panel = named(new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.ink), transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })), "net-panel");
  panel.rotation.y = Math.PI / 2;
  panel.position.set(0, (NET_CENTRE_HEIGHT + NET_POST_HEIGHT) / 2 - NET_DEPTH / 2, 0);
  g.add(panel);
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => {
    const z = -COURT.halfWidth + (i / 12) * COURT.width;
    return new THREE.Vector3(0, top(z) + 0.019, z);
  }));
  const tape = named(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.019, 6, false), mat("#f4f3ee", { roughness: 0.9 })), "net-tape");
  tape.castShadow = true;
  g.add(tape);
  return g;
}

function buildRacket(palette: Palette): { pivot: THREE.Group; racket: THREE.Group } {
  const pivot = named(new THREE.Group(), "racket-pivot");
  const racket = named(new THREE.Group(), "racket");
  const frameMat = mat(palette.ink, { roughness: 0.35, metalness: 0.4 });
  const head = named(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.0075, 8, 56), frameMat), "racket-frame");
  head.scale.set(0.82, 1.08, 1);
  head.position.y = 0.56;
  head.castShadow = true;
  racket.add(head);
  const sPts: number[] = [];
  const a = 0.115 * 0.82 - 0.006;
  const b = 0.115 * 1.08 - 0.006;
  for (let i = -9; i <= 9; i++) {
    const x = (i / 10) * a;
    const y = b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2));
    sPts.push(x, 0.56 - y, 0, x, 0.56 + y, 0);
  }
  for (let j = -11; j <= 11; j++) {
    const y = (j / 12) * b;
    const x = a * Math.sqrt(Math.max(0, 1 - (y / b) ** 2));
    sPts.push(-x, 0.56 + y, 0, x, 0.56 + y, 0);
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.Float32BufferAttribute(sPts, 3));
  racket.add(named(new THREE.LineSegments(sGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(palette.surface) })), "racket-strings"));
  const shaft = named(new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.3, 8), frameMat), "racket-shaft");
  shaft.position.y = 0.3;
  shaft.castShadow = true;
  racket.add(shaft);
  const throat = named(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 3, 1, true), frameMat), "racket-throat");
  throat.position.y = 0.432;
  throat.rotation.y = Math.PI / 6;
  racket.add(throat);
  const handle = named(new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.012, 0.2, 10), mat(palette.muted, { roughness: 0.95 })), "racket-handle");
  handle.position.y = 0.06;
  handle.castShadow = true;
  racket.add(handle);
  racket.scale.setScalar(RACKET_SCALE);
  racket.rotation.y = Math.PI / 2;
  pivot.add(racket);
  return { pivot, racket };
}

function buildShuttle(palette: Palette): THREE.Group {
  const g = named(new THREE.Group(), "shuttle");
  const cork = named(new THREE.Mesh(new THREE.SphereGeometry(0.0135, 16, 10), mat("#d9c7a3", { roughness: 0.9 })), "shuttle-cork");
  cork.castShadow = true;
  g.add(cork);
  const skirtGeo = new THREE.CylinderGeometry(0.033, 0.0125, 0.062, 16, 1, true);
  skirtGeo.translate(0, -0.031 - 0.004, 0);
  const skirt = named(new THREE.Mesh(skirtGeo, mat("#fbfbf8", { roughness: 0.85, side: THREE.DoubleSide })), "shuttle-skirt");
  skirt.castShadow = true;
  g.add(skirt);
  const band = named(new THREE.Mesh(new THREE.TorusGeometry(0.0128, 0.0018, 6, 20), mat(palette.accent)), "shuttle-band");
  band.rotation.x = Math.PI / 2;
  band.position.y = -0.006;
  g.add(band);
  g.scale.setScalar(SHUTTLE_SCALE);
  return g;
}

function buildFeeder(palette: Palette): THREE.Group {
  const g = named(new THREE.Group(), "feeder");
  const legMat = mat(palette.ink, { roughness: 0.5, metalness: 0.3 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = named(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.2, 6), legMat), `feeder-leg-${i}`);
    leg.position.set(Math.cos(a) * 0.28, 1.05, Math.sin(a) * 0.28);
    leg.lookAt(0, 2.4, 0);
    leg.rotateX(Math.PI / 2);
    leg.castShadow = true;
    g.add(leg);
  }
  const box = named(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.34), mat(palette.surface, { roughness: 0.6 })), "feeder-head");
  box.position.y = FEEDER[1] + 0.06;
  box.castShadow = true;
  g.add(box);
  const tube = named(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.7, 14), mat(palette.muted, { roughness: 0.5 })), "feeder-tube");
  tube.position.set(0.05, FEEDER[1] + 0.5, 0);
  g.add(tube);
  g.position.set(FEEDER[0] + 0.15, 0, 0);
  return g;
}

export interface PracticeScene {
  scene: THREE.Scene;
  shuttle: THREE.Group;
  pivot: THREE.Group;
  zone: THREE.Mesh;
  marker: THREE.Mesh;
}

export function buildPracticeScene(palette: Palette): PracticeScene {
  const scene = named(new THREE.Scene(), "intentos-practice");
  scene.background = new THREE.Color(palette.bg);
  scene.add(buildCourt(palette));
  scene.add(buildNet(palette));
  scene.add(buildFeeder(palette));
  const { pivot } = buildRacket(palette);
  scene.add(pivot);
  const shuttle = buildShuttle(palette);
  scene.add(shuttle);
  const zone = named(new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.012, 6, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.accentInk), transparent: true, opacity: 0.7 })), "hit-zone");
  zone.rotation.y = Math.PI / 2;
  zone.visible = false;
  scene.add(zone);
  const marker = named(new THREE.Mesh(new THREE.RingGeometry(0.07, 0.1, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.ink), transparent: true, opacity: 0.45, depthWrite: false })), "shuttle-marker");
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.004;
  scene.add(marker);
  const hemi = named(new THREE.HemisphereLight(0xffffff, new THREE.Color(palette.bg), 1.4), "hemi-light");
  scene.add(hemi);
  const sun = named(new THREE.DirectionalLight(0xffffff, 2.2), "key-light");
  sun.position.set(-5, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -9;
  sc.right = 9;
  sc.top = 6;
  sc.bottom = -6;
  sc.near = 1;
  sc.far = 30;
  scene.add(sun);
  return { scene, shuttle, pivot, zone, marker };
}

export function countMeshes(root: THREE.Object3D): number {
  let n = 0;
  root.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) n++;
  });
  return n;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpDir = new THREE.Vector3();

export function poseScene(ps: PracticeScene, state: SimState): void {
  const [x, y, z] = state.shuttle.p;
  ps.shuttle.position.set(x, y, z);
  tmpDir.set(state.shuttle.dir[0], state.shuttle.dir[1], state.shuttle.dir[2]);
  if (tmpDir.lengthSq() > 1e-6) ps.shuttle.quaternion.setFromUnitVectors(UP, tmpDir.normalize());
  ps.marker.position.set(x, 0.004, z);
  ps.marker.visible = state.phase === "incoming" || state.phase === "return";
  const c = state.contact?.p ?? [RACKET_X, 1.5, 0];
  ps.zone.position.set(c[0], c[1], c[2]);
  ps.zone.visible = state.phase === "incoming" && !state.swung;
  const reach = 0.56 * RACKET_SCALE;
  ps.pivot.position.set(c[0], c[1] - reach, c[2] + 0.05);
  const p = swingProgress(state);
  ps.pivot.rotation.z = p === null ? 0.35 : -1.3 * (1 - (1 - p) ** 3);
}

export const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number] }> = {
  behind: { pos: [-10.2, 4.6, 1.4], look: [-0.6, 1.25, 0] },
  side: { pos: [0.6, 5.2, 10.6], look: [0, 0.7, 0] },
  top: { pos: [0, 16, 0.001], look: [0, 0, 0] },
};

function framed(preset: CameraPreset, aspect: number, fovDeg: number): { pos: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3 } {
  const base = CAMERA_PRESETS[preset];
  const look = new THREE.Vector3(...base.look);
  const pos = new THREE.Vector3(...base.pos);
  const up = new THREE.Vector3(0, 1, 0);
  if (preset === "top") {
    const portrait = aspect < 1;
    up.set(portrait ? 1 : -0, 0, portrait ? 0 : -1);
    const t = Math.tan((fovDeg * Math.PI) / 360);
    const longSpan = COURT.length + 1.6;
    const shortSpan = COURT.width + 1.6;
    const vSpan = portrait ? longSpan : shortSpan;
    const hSpan = portrait ? shortSpan : longSpan;
    const a = portrait ? aspect : aspect;
    const h = Math.max(vSpan / 2 / t, hSpan / 2 / (t * a)) * 1.18;
    pos.set(0, h, 0.001);
    return { pos, look, up };
  }
  if (aspect < 1.2) {
    const dir = pos.clone().sub(look);
    dir.multiplyScalar(Math.min(1.9, Math.pow(1.2 / aspect, 0.62)));
    pos.copy(look).add(dir);
  }
  return { pos, look, up };
}

export function createView3D(canvas: HTMLCanvasElement, palette: Palette, opts: { reducedMotion: boolean }): View {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const ps = buildPracticeScene(palette);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  let preset: CameraPreset = "behind";
  let from = framed(preset, 1, camera.fov);
  let to = from;
  let blend = 1;
  let shake = 0;
  let lastSwingT: number | null = null;
  const apply = () => {
    const k = opts.reducedMotion ? 1 : 1 - (1 - blend) ** 3;
    camera.position.lerpVectors(from.pos, to.pos, k);
    camera.up.lerpVectors(from.up, to.up, k).normalize();
    const look = from.look.clone().lerp(to.look, k);
    if (shake > 0 && !opts.reducedMotion) camera.position.y += Math.sin(shake * 90) * 0.03 * shake * 4;
    camera.lookAt(look);
  };
  return {
    kind: "3d",
    render(state, dtReal) {
      poseScene(ps, state);
      if (blend < 1) blend = Math.min(1, blend + dtReal / 0.45);
      const hit = state.last.swing === "hit" && state.swingAt !== lastSwingT;
      if (hit) {
        lastSwingT = state.swingAt;
        shake = 0.25;
      }
      shake = Math.max(0, shake - dtReal);
      apply();
      renderer.render(ps.scene, camera);
    },
    resize(w, h, dpr) {
      renderer.setPixelRatio(Math.min(2, dpr));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      from = framed(preset, camera.aspect, camera.fov);
      to = from;
      blend = 1;
    },
    setCamera(next) {
      const cur = { pos: camera.position.clone(), look: to.look.clone(), up: camera.up.clone() };
      preset = next;
      from = cur;
      to = framed(next, camera.aspect, camera.fov);
      blend = opts.reducedMotion ? 1 : 0;
    },
    meshCount: () => countMeshes(ps.scene),
    settled: () => blend >= 1,
    async exportGlb() {
      return (await new GLTFExporter().parseAsync(ps.scene, { binary: true })) as ArrayBuffer;
    },
    dispose() {
      renderer.dispose();
    },
  };
}
