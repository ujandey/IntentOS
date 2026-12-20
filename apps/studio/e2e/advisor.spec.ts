import { expect, test } from "@playwright/test";
test("a shopkeeper can choose private stock planning, then switch to a public catalogue", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Describe what you want to make").fill("mai ek dukandaar hu mujhe apne dukan ke liye ek app chahiye");
  await page.getByRole("button", { name: "Show me directions" }).click();
  await page.getByRole("button", { name: "Track stock" }).click();
  await expect(page.getByText("Record deliveries and sales by item.")).toBeVisible();
  await page.getByRole("button", { name: "Show products" }).click();
  await expect(page.getByRole("heading", { name: "Three directions with your content" })).toBeVisible();
});
test("scroll clarification changes the visible advice", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Describe what you want to make").fill("game should look smooth and cool with scrolling");
  await page.getByRole("button", { name: "Show me directions" }).click();
  await expect(page.getByText("Parallax scrolling", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Snap to each section" }).click();
  await expect(page.getByText("Scroll snap", { exact: true })).toBeVisible();
  await expect(page.getByText("Parallax scrolling", { exact: true })).toHaveCount(0);
});
