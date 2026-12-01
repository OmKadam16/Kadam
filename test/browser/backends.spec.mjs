// D-56: one Kadam site against the same backend written in Node, Python and Ruby
// (test/backends). Login cookies, CSRF tokens, sends and the 401 redirect work
// whatever language the server is written in.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { compileProject } from "../../dist/compiler/project.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const BACKENDS = [
  ["Node", process.execPath, [join(root, "test/backends/node.mjs")]],
  ["Python", "python3", [join(root, "test/backends/python.py")]],
  ["Ruby", "ruby", [join(root, "test/backends/ruby.rb")]],
];

let site;
test.beforeAll(() => {
  const result = compileProject({ projectRoot: join(root, "test/fixtures/backend-site") });
  const errors = result.diagnostics.filter((d) => d.severity === "error");
  if (errors.length > 0) throw new Error(errors.map((d) => d.message).join("\n"));
  site = mkdtempSync(join(tmpdir(), "kadam-backend-site-"));
  for (const file of result.files) {
    mkdirSync(dirname(join(site, file.path)), { recursive: true });
    writeFileSync(join(site, file.path), file.contents);
  }
});

const freePort = () => new Promise((resolve) => {
  const probe = createServer().listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

async function start(command, args) {
  const port = await freePort();
  const child = spawn(command, [...args, String(port), site], { stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${command} did not start`)), 15000);
    child.stdout.on("data", (chunk) => { if (String(chunk).includes("ready")) { clearTimeout(timer); resolve(); } });
    child.on("exit", (code) => reject(new Error(`${command} exited with ${code}`)));
  });
  return { origin: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

for (const [name, command, args] of BACKENDS) {
  test.describe(`${name} backend`, () => {
    let backend;
    test.beforeAll(async () => { backend = await start(command, args); });
    test.afterAll(() => backend.stop());

    test("signed out: the page goes to sign in", async ({ page }) => {
      await page.goto(`${backend.origin}/`);
      await expect(page).toHaveURL(`${backend.origin}/login/`);
      await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    });

    test("signed in: data loads, and a send carries the session and the CSRF token", async ({ page }) => {
      await page.goto(`${backend.origin}/login/`);
      await page.evaluate(() => fetch("/session", { method: "POST" }));
      await page.goto(`${backend.origin}/`);
      await expect(page.getByText("Apples")).toBeVisible();
      await expect(page.getByText("Pears")).toBeVisible();
      await page.getByRole("button", { name: "Add one" }).click();
      await page.getByRole("button", { name: "Add one" }).click();
      await page.getByRole("button", { name: "Order" }).click();
      await expect(page.getByText("Thanks, your order is in")).toBeVisible();
      await expect(page.getByText("The order did not go through")).toBeHidden();
      const order = await page.evaluate(() => fetch("/api/last-order").then((response) => response.json()));
      expect(order).toEqual({ count: 2 });
    });

    test("search as you type, live text and a message", async ({ page }) => {
      await page.goto(`${backend.origin}/login/`);
      await page.evaluate(() => fetch("/session", { method: "POST" }));
      await page.goto(`${backend.origin}/`);
      await expect(page.getByText("Pears")).toBeVisible();
      await page.getByLabel("Search").fill("app");
      await expect(page.getByText("Apples")).toBeVisible();
      await expect(page.getByText("Pears")).toBeHidden();
      await page.getByLabel("Search").fill("zzz");
      await expect(page.getByText("No products yet")).toBeVisible();
      await page.getByLabel("Search").fill("");
      await expect(page.getByText("Pears")).toBeVisible();
      await expect(page.getByText("0 in your order")).toBeVisible();
      await page.getByRole("button", { name: "Add one" }).click();
      await expect(page.getByText("1 in your order")).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Added to your order" })).toBeVisible();
    });

    test("a send without the CSRF token is refused, and the page says so", async ({ page }) => {
      await page.goto(`${backend.origin}/login/`);
      await page.evaluate(() => fetch("/session", { method: "POST" }));
      await page.goto(`${backend.origin}/`);
      await expect(page.getByText("Apples")).toBeVisible();
      await page.evaluate(() => { document.cookie = "csrftoken=; Max-Age=0; path=/"; });
      await page.getByRole("button", { name: "Order" }).click();
      await expect(page.getByText("The order did not go through")).toBeVisible();
      await expect(page.getByText("Thanks, your order is in")).toBeHidden();
    });
  });
}
