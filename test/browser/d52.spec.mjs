// D-52: the new elements, CSS properties and library components, in Chrome
// (`npm run test:browser`) and Safari's engine (`npm run test:safari`).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { serve } from "./serve.mjs";

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
let site;
let library;
let lumora;
// Three sites are built before the first test; under a full parallel run that alone can take a while.
test.describe.configure({ timeout: 90000 });
test.beforeAll(async () => {
  test.setTimeout(90000);
  site = await serve(fileURLToPath(new URL("../fixtures/d52-site", import.meta.url)));
  library = await serve(fileURLToPath(new URL("../fixtures/library-d52-site", import.meta.url)));
  lumora = await serve(fileURLToPath(new URL("../../examples/showcase/lumora", import.meta.url)));
});
test.afterAll(async () => {
  for (const built of [site, library, lumora]) await new Promise((resolve) => built.server.close(resolve));
});

async function axe(page) {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      resultTypes: ["violations"],
    });
    return results.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(" ")) }));
  });
}

for (const [name, origin, route] of [["elements", () => site.origin, "/"], ["css", () => site.origin, "/css/"], ["library", () => library.origin, "/"]]) {
  test(`the ${name} page passes axe and fits a phone`, async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin()}${route}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width}px`).toBeLessThanOrEqual(0);
      expect(await axe(page), `${width}px`).toEqual([]);
    }
  });
}

test("the elements are what they say", async ({ page, browserName }) => {
  await page.goto(`${site.origin}/`);
  await expect(page.locator("blockquote")).toHaveText("We came for the mountains and stayed for the people.");
  await expect(page.locator("figure figcaption").first()).toHaveText("Maya, Patagonia 2025");
  await expect(page.getByRole("img", { name: "Picture of Kyoto at dusk" })).toBeVisible();
  await expect(page.getByRole("term")).toHaveCount(2);
  await expect(page.getByRole("definition")).toHaveCount(2);
  const progress = page.getByRole("progressbar", { name: "Trip filling up" });
  await expect(progress).toHaveAttribute("value", "9");
  const slider = page.getByRole("slider", { name: "Budget per day" });
  await expect(slider).toHaveValue("150");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("160");
  // The tooltip names nothing; it describes, and shows on keyboard focus.
  const copy = page.getByRole("button", { name: "Copy link", exact: true });
  await expect(copy).toHaveAccessibleDescription("Copies the trip address");
  const tip = page.locator(".kdm-tooltip");
  expect(await tip.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await copy.focus();
  // Safari moves keyboard focus with Option-Tab; a script focus does not match :focus-visible there.
  if (browserName !== "webkit") await expect.poll(() => tip.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await copy.hover();
  await expect.poll(() => tip.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await expect(page.locator("kbd")).toHaveText("Esc");
});

test("the CSS sentences take effect", async ({ page }) => {
  await page.goto(`${site.origin}/css/`);
  const style = (selector, property) => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);
  expect(await style("h1", "text-shadow")).not.toBe("none");
  expect(await style("ul", "list-style-type")).toContain("✓");
  expect(await style("ol", "list-style-type")).toBe("upper-roman");
  expect(await style("img", "mix-blend-mode")).toBe("multiply");
  expect(await style("img", "filter")).toContain("invert");
  expect(await page.getByRole("button", { name: "Not yet" }).evaluate((el) => getComputedStyle(el).cursor)).toBe("not-allowed");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("smooth");
  // With motion allowed, its changes take the time it says.
  expect(await page.getByRole("button", { name: "Not yet" }).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0.4s");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Print me" })).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await expect(page.getByRole("button", { name: "Print me" })).toBeVisible();
});

test("the phone menu: hidden links behind a Menu button on phones, a row on desktop", async ({ page }) => {
  {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(lumora.origin);
    const menu = page.getByRole("button", { name: "Menu" });
    const docs = page.getByRole("link", { name: "Docs" });
    await expect(docs).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.click();
    await expect(docs).toBeVisible();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(docs).toBeHidden();
    expect(await axe(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(menu).toBeHidden();
    await expect(docs).toBeVisible();
    expect(await axe(page)).toEqual([]);
  }
});
