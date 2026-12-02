// D-58 parts B and C: components with their own state, the carousel, the dropdown,
// in Chrome (`npm run test:browser`) and Safari's engine (`npm run test:safari`).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { serve } from "./serve.mjs";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
let site;
test.describe.configure({ timeout: 60000 });
test.beforeAll(async () => {
  test.setTimeout(60000);
  site = await serve(fileURLToPath(new URL("../fixtures/patterns-site", import.meta.url)));
});
test.afterAll(async () => {
  await new Promise((resolve) => site.server.close(resolve));
});

test("each counter keeps its own count", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  const add = page.getByRole("button", { name: "Add one" });
  await add.nth(0).click();
  await add.nth(0).click();
  await add.nth(1).click();
  await expect(page.getByText("2 clicks")).toBeVisible();
  await expect(page.getByText("1 clicks")).toBeVisible();
});

test("each disclosure opens its own details", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  await page.getByRole("button", { name: "Show more" }).first().click();
  await expect(page.getByText("More words here")).toHaveCount(2);
  await expect(page.getByText("More words here").first()).toBeVisible();
  await expect(page.getByText("More words here").nth(1)).toBeHidden();
});

test("the dropdown opens under its button and Escape closes it", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  const button = page.getByRole("button", { name: "Account" });
  await expect(page.getByRole("link", { name: "Profile" })).toBeHidden();
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  const link = page.getByRole("link", { name: "Profile" });
  await expect(link).toBeVisible();
  const [under, above] = await Promise.all([link.boundingBox(), button.boundingBox()]);
  expect(under.y).toBeGreaterThan(above.y);
  await page.keyboard.press("Escape");
  await expect(link).toBeHidden();
});

test("the carousel moves to the next slide and back", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(`${site.origin}/`);
  const track = page.locator('[data-kdm-id="home-photosSlides1"]');
  expect(await track.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "Next" }).click();
  await expect.poll(() => track.evaluate((node) => node.scrollLeft)).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Previous" }).click();
  await expect.poll(() => track.evaluate((node) => node.scrollLeft)).toBeLessThan(20);
});

test("the patterns page passes axe and fits a phone", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${site.origin}/`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0);
    await page.addScriptTag({ content: axeSource });
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`));
    expect(violations, `${width}px`).toEqual([]);
  }
});
