import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The transport merges platform-specific environment variables into the child.
// Drop them before loading any tool or third-party module.
const allowed = new Set(["HOME", "PATH", "SHELL", "TERM", "USER", "LOGNAME", "NODE_NO_WARNINGS", "INTENTOS_MCP_FAULTS"]);
for (const key of Object.keys(process.env)) if (!allowed.has(key)) delete process.env[key];

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      const parent = context.parentURL ?? "";
      if ((specifier.startsWith("./") || specifier.startsWith("../")) && parent.endsWith(".ts")) {
        for (const suffix of [".ts", "/index.ts"]) {
          const url = new URL(specifier + suffix, parent);
          if (existsSync(fileURLToPath(url))) return next(url.href, context);
        }
      }
      throw err;
    }
  },
});

await import("./server.ts");

