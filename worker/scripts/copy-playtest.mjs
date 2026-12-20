import { cpSync } from "node:fs";
cpSync(new URL("../../apps/edge/dist/playtest/", import.meta.url), new URL("../../web/dist/playtest/", import.meta.url), { recursive: true });

