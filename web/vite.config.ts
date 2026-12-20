import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { mockApi } from "./dev/mockApi.ts";

const useMock = process.env.MOCK === "1";
const workerUrl = process.env.WORKER_URL ?? "http://localhost:8787";

export default defineConfig({
  plugins: [react(), ...(useMock ? [mockApi()] : [])],
  server: {
    fs: { allow: [".."] },
    proxy: useMock ? undefined : { "/api": workerUrl },
  },
  build: { outDir: "dist", emptyOutDir: true },
});

