import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["e2e/**/*.e2e.ts"], testTimeout: 25_000, hookTimeout: 25_000, fileParallelism: false } });
