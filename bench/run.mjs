// D-53 token benchmark: what an agent spends to learn, write, read, edit and
// check the same page in Kadam (paragraphs, blocks) and in HTML with Tailwind.
//
//   npm run build && node bench/run.mjs            (estimated tokens)
//   ANTHROPIC_API_KEY=... node bench/run.mjs       (Anthropic's token counter)
//
// Writes bench/RESULTS.md. Uses Playwright (a dev dependency) for the
// accessibility-tree numbers and the built `kadam drive` for Kadam's.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const kadam = (...args) => spawnSync(process.execPath, [join(root, "dist/cli/main.js"), ...args], { encoding: "utf8", cwd: root, maxBuffer: 1 << 24 }).stdout;

// ---------------------------------------------------------------------------
// Tokens

/** An estimate close to a word-piece tokenizer: short words are one token, long ones split, each symbol is one. */
function estimate(text) {
  let tokens = 0;
  for (const piece of text.match(/[A-Za-z]+|\d+|\s+|[^\sA-Za-z\d]/g) ?? []) {
    if (/^\s+$/.test(piece)) tokens += piece.includes("\n") ? 1 : piece.length > 1 ? 1 : 0;
    else if (/^[A-Za-z]+$/.test(piece)) tokens += piece.length <= 7 ? 1 : Math.ceil(piece.length / 5);
    else if (/^\d+$/.test(piece)) tokens += Math.ceil(piece.length / 3);
    else tokens += 1;
  }
  return tokens;
}

const key = process.env.ANTHROPIC_API_KEY;
const cache = new Map();
async function count(text) {
  if (text === "") return 0;
  if (key === undefined) return estimate(text);
  if (cache.has(text)) return cache.get(text);
  const response = await fetch("https://api.anthropic.com/v1/messages/count_tokens", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-5-5", messages: [{ role: "user", content: text }] }),
  });
  if (!response.ok) throw new Error(`count_tokens answered ${response.status}`);
  // The message wrapper costs a few tokens of its own; take them off.
  const value = Math.max(0, (await response.json()).input_tokens - 7);
  cache.set(text, value);
  return value;
}

/** Claude's image cost: width × height / 750. */
const SCREENSHOT = Math.round((1280 * 800) / 750);

// ---------------------------------------------------------------------------
// Pages

function files(dir, keep) {
  const out = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) {
        if (name !== "dist" && name !== "assets" && name !== "screenshots") walk(path);
      } else if (keep(name)) out.push(path);
    }
  };
  walk(dir);
  return out;
}
const sourceOf = (dir, keep) => files(dir, keep).map((path) => readFileSync(path, "utf8")).join("\n");

const PAGES = [
  {
    id: "dashboard",
    title: "Dashboard (app: header, dialog, stats, grid, scrolling log)",
    // The reference topics an agent reads for this page, after the core.
    topics: ["layout", "forms"],
    variants: {
      paragraphs: { dir: join(root, "bench/dashboard/paragraphs"), kadam: true },
      blocks: { dir: join(root, "examples/reference/dashboard"), kadam: true },
      tailwind: { dir: join(root, "bench/dashboard/tailwind"), kadam: false, assets: join(root, "examples/reference/dashboard/assets") },
    },
    // Each step: what drive does, and a Playwright action for the other two ways of checking.
    steps: [
      { drive: null, act: async () => {} },
      { drive: "click button3", blocks: "click inviteButton", act: async (page) => page.getByRole("button", { name: "Invite", exact: true }).click() },
      { drive: 'type field1 "sam@example.com"', blocks: 'type inviteEmail "sam@example.com"', act: async (page) => page.getByLabel("Email address").fill("sam@example.com") },
      { drive: "press Escape", act: async (page) => page.keyboard.press("Escape") },
      { drive: "width 390", act: async (page) => page.setViewportSize({ width: 390, height: 800 }) },
      { drive: "check", act: async () => {} },
    ],
  },
  {
    id: "fernwood",
    title: "Fernwood (marketing: fonts, image cards from data, motion, form)",
    topics: ["layout", "style", "motion"],
    variants: {
      paragraphs: { dir: join(root, "examples/showcase/fernwood"), kadam: true },
      tailwind: { dir: join(root, "bench/fernwood/tailwind"), kadam: false, assets: join(root, "examples/showcase/fernwood/assets") },
    },
    steps: [
      { drive: null, act: async () => {} },
      { drive: "hover trip11-card1", act: async (page) => page.locator("article").first().hover() },
      { drive: 'type field1 "me@example.com"', act: async (page) => page.getByLabel("Email address").fill("me@example.com") },
      { drive: "click button3", act: async (page) => page.getByRole("button", { name: "Subscribe" }).click() },
      { drive: "width 390", act: async (page) => page.setViewportSize({ width: 390, height: 800 }) },
      { drive: "check", act: async () => {} },
    ],
  },
];

const isKadamSource = (name) => name.endsWith(".kdm") || name.endsWith(".json");

// ---------------------------------------------------------------------------
// The accessibility-tree way: a fresh snapshot after every step, as browser tools return.

async function serveStatic(dir, assets) {
  const types = { ".html": "text/html", ".svg": "image/svg+xml", ".css": "text/css", ".js": "text/javascript" };
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    const candidates = path.startsWith("/assets/") ? [join(assets, path.slice("/assets/".length))] : [join(dir, path === "/" ? "index.html" : path)];
    for (const file of candidates) {
      let body;
      try {
        body = readFileSync(file);
      } catch {
        continue;
      }
      response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

async function treeTokens(origin, steps, browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  await page.goto(origin);
  await page.waitForTimeout(500);
  let total = 0;
  for (const step of steps) {
    await step.act(page);
    await page.waitForTimeout(200);
    total += await count(await page.locator("body").ariaSnapshot());
  }
  await page.close();
  return total;
}

// ---------------------------------------------------------------------------

async function editTokens(variant, edits) {
  let total = 0;
  for (const edit of edits) {
    for (const change of edit) {
      const text = readFileSync(join(variant.dir, change.file), "utf8");
      const hits = text.split(change.old).length - 1;
      if (hits !== 1) throw new Error(`${variant.dir}/${change.file}: the edit's old text appears ${hits} times`);
      // An editing tool sends the old text, the new text and about 20 tokens around them.
      total += (await count(change.old)) + (await count(change.new)) + 20;
    }
  }
  return total;
}

const edits = JSON.parse(readFileSync(join(root, "bench/edits.json"), "utf8"));
const core = await count(kadam("explain", "--agent"));
const browser = await chromium.launch({ channel: "chrome" });
const rows = [];
for (const spec of PAGES) {
  let learn = core;
  for (const topic of spec.topics) learn += await count(kadam("explain", "--agent", topic));
  for (const [name, variant] of Object.entries(spec.variants)) {
    const source = variant.kadam ? sourceOf(variant.dir, isKadamSource) : readFileSync(join(variant.dir, "index.html"), "utf8");
    const write = await count(source);
    const read = variant.kadam ? await count(kadam("outline", variant.dir)) : write;
    const edit = await editTokens(variant, edits[spec.id].map((entry) => entry[name]).filter(Boolean));
    let check;
    let checkHow;
    if (variant.kadam) {
      const script = spec.steps.map((step) => (name === "blocks" && step.blocks !== undefined ? step.blocks : step.drive)).filter((line) => line !== null).join("; ");
      const transcript = kadam("drive", variant.dir, "--do", script);
      // The command itself, plus what drive says back.
      check = (await count(transcript)) + (await count(script)) + 20;
      checkHow = "kadam drive";
      // D-54: the same steps saved as a check; after each edit the agent runs `kadam test`.
      const copy = mkdtempSync(join(tmpdir(), "kadam-bench-"));
      cpSync(variant.dir, copy, { recursive: true, filter: (path) => !path.includes("/dist") });
      mkdirSync(join(copy, "checks"), { recursive: true });
      writeFileSync(join(copy, "checks/bench.check"), script.split("; ").join("\n") + "\n");
      var recheck = (await count(kadam("test", copy))) + (await count("kadam test")) + 20;
    } else {
      const { server, origin } = await serveStatic(variant.dir, variant.assets);
      const tree = await treeTokens(origin, spec.steps, browser);
      server.close();
      check = { tree, screenshots: spec.steps.length * (SCREENSHOT + 60) };
      checkHow = "tree / screenshots";
    }
    rows.push({ page: spec.id, title: spec.title, name, learn: variant.kadam ? learn : 0, write, read, edit, check, checkHow, steps: spec.steps.length, recheck: variant.kadam ? recheck : check });
  }
}
await browser.close();

// ---------------------------------------------------------------------------
// Results

const loop = (row, checkWith) => row.learn + row.write + row.read + row.edit + checkWith;
const lines = [
  "# Token benchmark (D-53)",
  "",
  `Tokens are ${key === undefined ? "**estimated** with a word-piece rule (run with ANTHROPIC_API_KEY for exact counts)" : "counted by Anthropic's token counter"}.`,
  `Generated by \`node bench/run.mjs\` on ${new Date().toISOString().slice(0, 10)}. A screenshot is ${SCREENSHOT} tokens (1280×800, width × height / 750) plus about 60 for the action.`,
  "",
  "The loop: learn the language once, write the page, read it before editing, make three edits, then check it in a browser.",
  "Learning is paid once per session; Tailwind costs nothing to learn because agents already know it.",
  "",
];
for (const spec of PAGES) {
  const here = rows.filter((row) => row.page === spec.id);
  lines.push(`## ${spec.title}`, "", `Checking is ${spec.steps.length} browser steps (open, act, change width, check). Learning is the core reference plus the ${spec.topics.join(", ")} topics.`, "");
  lines.push("| | Learn | Write | Read | 3 edits | Check | Whole loop |", "| --- | --: | --: | --: | --: | --: | --: |");
  for (const row of here) {
    if (typeof row.check === "number") {
      lines.push(`| Kadam ${row.name} | ${row.learn} | ${row.write} | ${row.read} | ${row.edit} | ${row.check} (drive) | **${loop(row, row.check)}** |`);
    } else {
      lines.push(`| Tailwind, checked with screenshots | 0 | ${row.write} | ${row.read} | ${row.edit} | ${row.check.screenshots} | **${loop(row, row.check.screenshots)}** |`);
      lines.push(`| Tailwind, checked with an accessibility tree | 0 | ${row.write} | ${row.read} | ${row.edit} | ${row.check.tree} | **${loop(row, row.check.tree)}** |`);
    }
  }
  const tailwind = here.find((row) => row.name === "tailwind");
  const best = here.filter((row) => typeof row.check === "number").sort((a, b) => loop(a, a.check) - loop(b, b.check))[0];
  if (tailwind !== undefined && best !== undefined) {
    const vsShots = loop(best, best.check) / loop(tailwind, tailwind.check.screenshots);
    const vsTree = loop(best, best.check) / loop(tailwind, tailwind.check.tree);
    lines.push("", `Kadam ${best.name} costs **${Math.round(vsShots * 100)}%** of Tailwind checked with screenshots, and **${Math.round(vsTree * 100)}%** of Tailwind checked with an accessibility tree.`);
    lines.push(`Without the one-time cost of learning: **${Math.round(((loop(best, best.check) - best.learn) / loop(tailwind, tailwind.check.screenshots)) * 100)}%** and **${Math.round(((loop(best, best.check) - best.learn) / loop(tailwind, tailwind.check.tree)) * 100)}%**.`, "");
  }
}
lines.push(
  "## Checking again after every edit (D-54)",
  "",
  "After each of the three edits the agent checks that nothing broke. Kadam runs its saved checks (`kadam test`, one line when they pass); Tailwind repeats every browser step.",
  "",
  "| Page | Kadam, kadam test | Tailwind, accessibility tree | Tailwind, screenshots |",
  "| --- | --: | --: | --: |",
);
for (const spec of PAGES) {
  const here = rows.filter((row) => row.page === spec.id);
  const kadamRow = here.filter((row) => typeof row.check === "number").sort((a, b) => a.recheck - b.recheck)[0];
  const tailwind = here.find((row) => row.name === "tailwind");
  if (kadamRow !== undefined && tailwind !== undefined) {
    lines.push(`| ${spec.title} | ${3 * kadamRow.recheck} | ${3 * tailwind.recheck.tree} | ${3 * tailwind.recheck.screenshots} |`);
  }
}
lines.push(
  "",
  "## What this does not measure",
  "",
  "- Retries: a sentence Kadam does not know costs an error and a second try; HTML rarely fails to parse but often looks wrong.",
  "- Thinking and planning tokens, which depend on the agent more than the language.",
  "- Whether the Tailwind pages are pixel-identical to the Kadam ones; they carry the same content and behaviour.",
  "",
);
writeFileSync(join(root, "bench/RESULTS.md"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
