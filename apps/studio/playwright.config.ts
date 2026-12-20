import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = 5311;
if (!process.env.TEST_WORKER_INDEX) {
  process.env.INTENTOS_E2E_DATA = mkdtempSync(join(tmpdir(), "intentos-e2e-data-"));
}

export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: "chrome",
    headless: true,
    viewport: null,
    launchOptions: { args: ["--window-size=1440,960"] },
    acceptDownloads: true,
  },
  webServer: {
    command: "node --import tsx src/server/main.ts",
    env: {
      INTENTOS_PORT: String(PORT),
      INTENTOS_DATA_DIR: process.env.INTENTOS_E2E_DATA!,
      INTENTOS_VOICE_URL: "off",
      INTENTOS_OLLAMA_URL: "http://127.0.0.1:5319",
    },
    url: `http://127.0.0.1:${PORT}/api/status`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
