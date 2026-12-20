import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(import.meta.dirname, "src/web"),
  base: "/playtest/",
  publicDir: false,
  build: {
    outDir: resolve(import.meta.dirname, "dist/playtest"),
    emptyOutDir: true,
    target: "es2022",
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { index: resolve(import.meta.dirname, "src/web/index.html"), join: resolve(import.meta.dirname, "src/web/join.html") },
    },
  },
});
