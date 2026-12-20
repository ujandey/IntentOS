import { expect, it } from "vitest";
import { makeApp } from "./helpers";
import { inspectExport } from "../src/server/shield";
import { SAMPLE_TOURNAMENT } from "@intentos/contracts";
import { renderSiteHTML } from "@intentos/renderer";

it("requires a session on private reads and prevents caching", async () => {
  const s = await makeApp();
  try {
    for (const path of ["/api/projects", "/api/projects/example/context", "/api/projects/example/receipt"]) {
      expect((await s.call("GET", path, undefined, { cookie: "" })).status).toBe(401);
    }
    const read = await s.call("GET", "/api/projects");
    expect(read.status).toBe(200);
    expect(read.res.headers["cache-control"]).toContain("no-store");
  } finally {
    await s.app.close();
  }
});

it("requires the complete offline policy exactly once in the head before active content", () => {
  const html = renderSiteHTML(SAMPLE_TOURNAMENT, { mode: "export", goal: null, nonce: null, assets: { courtSvg: null } });
  const policy = html.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)![0];
  expect(inspectExport(html).status).toBe("pass");
  for (const changed of [
    html.replace("img-src data:", "img-src https:"),
    html.replace("default-src", "default-src *; default-src"),
    html.replace("default-src", "script-src-elem *; default-src"),
    html.replace(policy, "").replace("</body>", policy + "</body>"),
    html.replace("<head>", "<head><style>p{color:red}</style>"),
  ]) expect(inspectExport(changed).status).toBe("fail");
});

