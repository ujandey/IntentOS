import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures");
export const fixture = (name: string): string => readFileSync(join(dir, name), "utf8");
export const XQC1 = fixture("xqc-1.txt");
export const XQC2 = fixture("xqc-2.txt");
export const HINGLISH1 = fixture("hinglish-1.txt");

