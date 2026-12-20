import { mkdirSync, writeFileSync } from "node:fs";
import { renderSiteHTML } from "../src";
import { ALL } from "../test/fixtures";

const dir = process.argv[2] ?? "/tmp/intentos-renderer-samples";
mkdirSync(dir, { recursive: true });
for (const [layout, spec] of Object.entries(ALL)) {
  const html = renderSiteHTML(spec, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } });
  writeFileSync(`${dir}/${layout}.html`, html);
  console.log(layout, html.length);
}
