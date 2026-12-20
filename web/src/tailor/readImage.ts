import type { Reference } from "../../../shared/tailor";
import { summarise, type Rgb } from "../../../shared/tailor/color";

const SIDE = 72;
const MAX_BYTES = 15 * 1024 * 1024;

/** Measure a reference image entirely on this device: nothing is uploaded. */
export async function readImage(file: File): Promise<Reference> {
  if (!file.type.startsWith("image/")) throw new Error("That file is not an image.");
  if (file.size > MAX_BYTES) throw new Error("That image is over 15 MB. Try a screenshot instead.");
  const bitmap = await createImageBitmap(file, { resizeWidth: SIDE, resizeHeight: SIDE, resizeQuality: "low" });
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot read images.");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, SIDE, SIDE);

  // 4 bits per channel buckets; average the real colour inside each bucket.
  const buckets = new Map<number, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    cur.r += r; cur.g += g; cur.b += b; cur.n++;
    buckets.set(key, cur);
  }
  const colors: { rgb: Rgb; weight: number }[] = [...buckets.values()].map((c) => ({ rgb: { r: c.r / c.n, g: c.g / c.n, b: c.b / c.n }, weight: c.n }));
  const s = summarise(colors);
  if (!s) throw new Error("Could not read any colours from that image.");
  return { kind: "image", label: file.name.slice(0, 80) || "reference image", ...s };
}

