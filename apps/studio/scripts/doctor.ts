import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { probeOllama } from "../src/intent/ollama";

const here = dirname(fileURLToPath(import.meta.url));
const lines: [string, "ok" | "missing" | "optional", string][] = [];
const [maj, min] = process.versions.node.split(".").map(Number) as [number, number];
lines.push(["Node.js", maj > 22 || (maj === 22 && min >= 12) ? "ok" : "missing", `v${process.versions.node} (need 22.12 or newer)`]);

function which(bin: string, args: string[]): string | null {
  try {
    return execFileSync(bin, args, { encoding: "utf8", timeout: 4000, stdio: ["ignore", "pipe", "ignore"] }).split("\n")[0]!.trim();
  } catch {
    return null;
  }
}

const s = await probeOllama();
lines.push(["Ollama", s.reachable ? "ok" : "optional", s.reachable ? `running on 127.0.0.1:11434, v${s.version ?? "?"}` : "not running. Without it the studio uses manual mode. Install from ollama.com"]);
lines.push(["Model qwen3.5:4b or 2b", s.chosen ? "ok" : "optional", s.chosen ? `${s.chosen} installed (digest ${s.digest?.slice(0, 12) ?? "?"})${s.alternatives.length ? `, also ${s.alternatives.join(", ")}` : ""}` : "not installed. Run: ollama pull qwen3.5:4b (or qwen3.5:2b on 8 GB machines). Optional: OLLAMA_NO_CLOUD=1, then restart Ollama"]);
const ff = which("ffmpeg", ["-version"]);
const fp = which("ffprobe", ["-version"]);
lines.push(["ffmpeg and ffprobe", ff && fp ? "ok" : "optional", ff && fp ? ff : "not found. Video trim and thumbnails stay unavailable; everything else works"]);
const chrome = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"].find((p) => existsSync(p));
lines.push(["Google Chrome (for npm run test:e2e)", chrome ? "ok" : "optional", chrome ?? "not found. Only the browser tests need it"]);
const ui = resolve(here, "../dist/ui/index.html");
lines.push(["Built UI", existsSync(ui) ? "ok" : "missing", existsSync(ui) ? "dist/ui is present" : "run: npm run build -w apps/studio"]);

for (const [name, st, detail] of lines) console.log(`${st === "ok" ? "OK      " : st === "optional" ? "OPTIONAL" : "MISSING "} ${name}: ${detail}`);
console.log("\nDoctor never installs anything. Start with: npm run start -w apps/studio, then open http://127.0.0.1:5310/");
process.exit(lines.some(([, st]) => st === "missing") ? 1 : 0);

