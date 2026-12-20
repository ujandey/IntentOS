import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { create, downloadAndExtract, openOffline } from "./helpers";

test("catalogue and scroll choice survive a real offline export",async({page,browser})=>{
  await create(page,"Bakery: Rye loaf ₹95, Seed roll ₹45. Cool smooth scrolling");
  await page.getByRole("button",{name:"Snap to each section",exact:true}).click();
  await expect(page.getByRole("button",{name:"Snap to each section",exact:true})).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:"Use this direction"}).first().click();
  const {dir,files}=await downloadAndExtract(page);
  expect(files).toEqual(expect.arrayContaining(["concepts.json","SECURITY.md","ACCEPTANCE.md","DESIGN_TOKENS.json"]));
  const spec=JSON.parse(readFileSync(join(dir,"site.json"),"utf8"));
  expect(spec.scroll).toBe("snap");
  expect(spec.content.items.map((x:{price:number})=>x.price)).toEqual([95,45]);
  const off=await openOffline(browser,dir);
  try{
    await expect(off.page.getByText("Seed roll",{exact:true}).first()).toBeVisible();
    await expect(off.page.locator("html")).toHaveCSS("scroll-snap-type",/y/);
    await off.page.emulateMedia({reducedMotion:"reduce"});
    await expect(off.page.locator("html")).toHaveCSS("scroll-snap-type","none");
    expect(off.external).toEqual([]);
    expect(off.errors).toEqual([]);
  }finally{await off.ctx.close()}
});
