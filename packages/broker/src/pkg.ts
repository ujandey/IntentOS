import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface InstalledPackage {
  dir: string;
  json: { name: string; version: string; bin?: Record<string, string> | string; optionalDependencies?: Record<string, string> };
}

export function findInstalledPackage(name: string, from: string = import.meta.dirname): InstalledPackage | null {
  let dir = from;
  for (;;) {
    const candidate = path.join(dir, "node_modules", ...name.split("/"), "package.json");
    if (existsSync(candidate)) {
      const json = JSON.parse(readFileSync(candidate, "utf8")) as InstalledPackage["json"];
      if (json.name === name) return { dir: path.dirname(candidate), json };
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

