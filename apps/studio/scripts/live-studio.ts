// Opt-in integration check. Uses the running loopback Studio and creates a demo project.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { create, downloadAndExtract, openOffline } from "../e2e/helpers";

const baseURL="http://127.0.0.1:5310";
const model="qwen3.5:4b";
const status=await fetch(baseURL+"/api/status").then(r=>r.json());
assert.equal(status.ollama.chosen,model,"Studio must detect the local 4B model");
const browser=await chromium.launch({channel:"chrome"});
try {
  const page=await browser.newPage({baseURL});
  page.setDefaultTimeout(20000);
  const start=Date.now();
  await create(page,"Make a website for Juniper Bakery. Customers should shortlist products. No purple. Rye loaf ₹95, Seed roll ₹45.");
  const interpreted=Date.now();
  assert.ok(await page.getByText("Read by the local model on this device",{exact:true}).isVisible(),"Manual fallback");
  await page.getByRole("button",{name:"Use this direction"}).first().click();
  const {dir}=await downloadAndExtract(page);
  const json=(file:string)=>JSON.parse(readFileSync(join(dir,file),"utf8"));
  const receipt=json("receipt.json");
  const spec=json("site.json");
  console.log(JSON.stringify({dir,interpretMs:interpreted-start,model:status.ollama.chosen,digest:status.ollama.digest,attempts:receipt.modelAttempts,usage:receipt.inference,domain:spec.domain,title:spec.title,concepts:json("concepts.json")}));
  assert.equal(json("BRIEF.json").origin,"qwen");
  assert.ok(receipt.modelAttempts.some((a:{model:string;ok:boolean})=>a.model===model&&a.ok));
  assert.equal(spec.title,"Juniper Bakery");
  assert.ok(json("BRIEF.json").avoid.some((a:{text:string})=>a.text==="No purple"));
  assert.deepEqual(spec.content.items.map((i:{price:number})=>i.price),[95,45]);
  const off=await openOffline(browser,dir);
  try {
    const action=off.page.locator('[data-act="primary"]:visible').first();
    await action.click();
    assert.equal(await action.getAttribute("aria-pressed"),"true");
    await action.click();
    assert.equal(await action.getAttribute("aria-pressed"),"false");
    assert.deepEqual(off.external,[]);
    assert.deepEqual(off.errors,[]);
    console.log("Offline shortlist and removal passed in",Date.now()-start,"ms total");
  } finally { await off.ctx.close(); }
} finally { await browser.close(); }

