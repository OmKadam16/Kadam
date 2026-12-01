// D-55: tabs, in Chrome (`npm run test:browser`) and Safari's engine (`npm run test:safari`).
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
  site = await serve(fileURLToPath(new URL("../fixtures/tabs-site", import.meta.url)));
});
test.afterAll(async () => {
  await new Promise((resolve) => site.server.close(resolve));
});

const tab = (page, name) => page.getByRole("tab", { name, exact: true });

test("tabs start on the chosen tab and show only its panel", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  await expect(tab(page, "Yearly")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Yearly" })).toBeVisible();
  await expect(page.getByText("$12 a month")).toBeHidden();
  await expect(page.getByRole("tab")).toHaveCount(5);
  // The labels heading each panel are for pages without JavaScript only.
  await expect(page.locator(".kdm-tab-heading").first()).toBeHidden();
});

test("a click selects a tab; arrows, Home and End move between them", async ({ page, browserName }) => {
  await page.goto(`${site.origin}/`);
  await tab(page, "Monthly").click();
  await expect(tab(page, "Monthly")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("$12 a month")).toBeVisible();
  await expect(page.getByText("$120 a year")).toBeHidden();
  await tab(page, "Monthly").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Yearly")).toBeFocused();
  await expect(page.getByText("$120 a year")).toBeVisible();
  await page.keyboard.press("End");
  await expect(tab(page, "Team")).toBeFocused();
  await expect(page.getByRole("button", { name: "Book a call" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Monthly")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(tab(page, "Monthly")).toBeFocused();
  // Only the selected tab is in the Tab order; Tab goes on to its panel.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(page.getByRole("tabpanel", { name: "Monthly" })).toBeFocused();
});

test("pill tabs fill the selected one with the accent colour", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  const selected = tab(page, "Mac");
  await expect(selected).toHaveAttribute("aria-selected", "true");
  expect(await selected.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe("rgb(37, 99, 235)");
  expect(await selected.evaluate((node) => getComputedStyle(node).borderRadius)).toBe("999px");
});

test("tabs pass axe and fit a phone, in light and dark", async ({ page }) => {
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${site.origin}/`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${scheme} ${width}px`).toBeLessThanOrEqual(0);
      await page.addScriptTag({ content: axeSource });
      const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] } })).violations.map((v) => v.id));
      expect(violations, `${scheme} ${width}px`).toEqual([]);
    }
  }
});

test("without JavaScript every panel shows under its label", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${site.origin}/`);
  await expect(page.getByText("$12 a month")).toBeVisible();
  await expect(page.getByText("$120 a year")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Monthly" })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await context.close();
});
