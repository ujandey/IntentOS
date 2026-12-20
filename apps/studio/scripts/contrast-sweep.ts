import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { LAYOUTS, SAMPLE_TOURNAMENT, SAMPLE_SHOP } from "@intentos/contracts";
import { renderSiteHTML } from "@intentos/renderer";
import { PALETTES } from "../src/shared/palettes";
import { SAMPLE_CONTENT } from "../../../packages/renderer/test/fixtures";

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const base = { tournament: SAMPLE_TOURNAMENT, shop: SAMPLE_SHOP, content: SAMPLE_CONTENT } as const;
const b = await chromium.launch({ channel: "chrome", headless: false });
const page = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
const fails: string[] = [];
for (const p of PALETTES) for (const domain of ["tournament", "shop", "content"] as const) for (const layout of LAYOUTS[domain]) {
  const spec = { ...base[domain], layout, tokens: { ...base[domain].tokens, palette: p.palette, motion: (process.env.MOTION ?? "none") as "none" } };
  writeFileSync("/tmp/intentos-axe/p.html", renderSiteHTML(spec as never, { mode: "export", nonce: "x".repeat(24), goal: null, assets: { courtSvg: null } }));
  await page.goto("file:///tmp/intentos-axe/p.html");
  await page.waitForTimeout(Number(process.env.SETTLE_MS ?? 0)); await page.evaluate(axe);
  const r = await page.evaluate(async () => (await (window as any).axe.run(document, { runOnly: ["color-contrast"] })).violations.map((v: any) => v.nodes.map((n: any) => `${n.target.join(" ")} :: ${n.any[0]?.data?.contrastRatio}`)).flat());
  for (const x of r) fails.push(`${p.id} ${layout} ${x}`);
}
await b.close();
console.log(fails.length ? fails.join("\n") : "no contrast failures");

