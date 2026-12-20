import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createStudioApp } from "./app";
import { createBroker } from "./deps";
import { ollamaBase } from "../intent/ollama";
import { DEFAULT_VOICE_URL } from "./voice";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, "../..");
const port = Number(process.env.INTENTOS_PORT ?? 5310);
if (!Number.isInteger(port) || port < 5310 || port > 5319) throw new Error("INTENTOS_PORT must be between 5310 and 5319");

const dataDir = process.env.INTENTOS_DATA_DIR ?? resolve(pkg, "data");
const broker = await createBroker({ dataDir: resolve(dataDir, "broker"), allowRemote: false, budgetInr: 0 });
const { app } = await createStudioApp({
  dataDir,
  uiDir: resolve(pkg, "dist/ui"),
  port,
  broker,
  ollamaBase: ollamaBase(process.env.INTENTOS_OLLAMA_URL),
  recordedDir: resolve(pkg, "examples/recorded-run"),
  voice: process.env.INTENTOS_VOICE_URL === "off" ? undefined : { url: process.env.INTENTOS_VOICE_URL ?? DEFAULT_VOICE_URL },
});

const shutdown = async () => {
  await app.close();
  await broker.dispose();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ host: "127.0.0.1", port });
console.log(`IntentOS studio: http://127.0.0.1:${port}/`);

