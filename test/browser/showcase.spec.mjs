// A showcase page (examples/showcase/fernwood): four built-in fonts, image cards
// with shadows, and every kind of motion, checked with motion on and off.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { serve } from "./serve.mjs";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const root = fileURLToPath(new URL("../../examples/showcase/fernwood", import.meta.url));
let site;
test.beforeAll(async () => {
  site = await serve(root);
});
test.afterAll(async () => {
  await new Promise((resolve) => site.server.close(resolve));
});

test("the four fonts load from the build", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() => [...new Set([...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family.replaceAll('"', "")))].sort());
  expect(loaded).toEqual(["Caveat", "Fraunces", "Inter", "JetBrains Mono"]);
  expect(await page.locator("h1").evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Fraunces/);
});

for (const width of [390, 1280]) {
  test(`fits the screen, cards line up, and the email row holds at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${site.origin}/`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const cards = page.locator(".kdm-kind-card");
    await expect(cards).toHaveCount(6);
    const boxes = await Promise.all([0, 1, 2].map((index) => cards.nth(index).boundingBox()));
    if (width === 1280) {
      expect(new Set(boxes.map((box) => Math.round(box.height))).size, "one row, one height").toBe(1);
      const field = await page.getByLabel("Email address").boundingBox();
      const button = await page.getByRole("button", { name: "Subscribe" }).boundingBox();
      expect(Math.round(field.y + field.height)).toBe(Math.round(button.y + button.height));
    }
    const avatar = await page.locator('img[src$="avatar.svg"]').boundingBox();
    expect(Math.round(avatar.width)).toBe(Math.round(avatar.height));
    expect(await page.locator('img[src$="avatar.svg"]').evaluate((el) => getComputedStyle(el).clipPath)).toBe("circle(50%)");
  });
}

test("with motion on: words, stagger, hover, shine, fill, scroll, glow and ripple", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(`${site.origin}/`);
  expect(await page.evaluate(() => getComputedStyle(document.body).animationName)).toBe("kdm-page-fade");
  await expect(page.locator("h1 span")).toHaveCount(8);
  await expect(page.locator("h1")).toHaveText("Slow journeys to the edges of the map");

  const shine = page.getByRole("link", { name: "Plan a trip" }).or(page.getByRole("button", { name: "Plan a trip" }));
  const before = await shine.evaluate((el) => getComputedStyle(el, "::before").transform);
  await shine.hover();
  await expect.poll(() => shine.evaluate((el) => getComputedStyle(el, "::before").transform)).not.toBe(before);

  const cards = page.locator(".kdm-kind-card");
  expect(await cards.nth(1).evaluate((el) => getComputedStyle(el).animationDelay)).toBe("0.1s");
  await cards.first().scrollIntoViewIfNeeded();
  await cards.first().hover();
  await expect.poll(() => cards.first().evaluate((el) => getComputedStyle(el).scale)).toBe("1.05");

  const letter = page.locator("section", { hasText: "Letters from the road" });
  await letter.scrollIntoViewIfNeeded();
  const box = await letter.boundingBox();
  await page.mouse.move(box.x + 300, box.y + 100);
  await page.mouse.move(box.x + 320, box.y + 140);
  await expect.poll(() => letter.evaluate((el) => getComputedStyle(el, "::after").backgroundImage)).toMatch(/at 3(19|20)(\.\d+)?px 1(39|40)(\.\d+)?px/);

  const subscribe = page.getByRole("button", { name: "Subscribe" });
  await subscribe.click();
  await expect(subscribe.locator(".kdm-ripple")).toHaveCount(1);
  await expect(subscribe).toHaveAccessibleName("Subscribe");
});

test("with reduced motion, nothing moves and all the text is there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${site.origin}/`);
  expect(await page.evaluate(() => getComputedStyle(document.body).animationName)).toBe("none");
  expect(await page.locator(".kdm-kind-card").first().evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await expect(page.locator("h1")).toHaveText("Slow journeys to the edges of the map");
});

test("passes axe", async ({ page }) => {
  await page.goto(`${site.origin}/`);
  await page.addScriptTag({ content: axeSource });
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      resultTypes: ["violations"],
    });
    return results.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(" ")) }));
  });
  expect(violations).toEqual([]);
});
