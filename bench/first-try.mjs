// First-try test (D-53): can an agent that has never seen Kadam build pages
// from the agent reference alone? A GPT model gets the ~900-token core
// reference, the kadam tools and three short briefs. Each page is then
// checked by saved checks it never saw. Everything it got wrong is reported.
//
//   1. Put your key in .env (OPENAI_API_KEY=...). Git ignores that file.
//   2. npm run first-try
//
// Writes bench/FIRST-TRY.md (the report) and keeps each page it built in
// bench/first-try-runs/ (ignored by git). FIRST_TRY_MOCK=1 runs the whole
// thing with a scripted stand-in instead of the API, to test the plumbing.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// ---------------------------------------------------------------------------
// Settings, from the environment or .env (the environment wins).

function readEnvFile() {
  const path = join(root, ".env");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match === null || match[2] === "") continue;
    const value = match[2].replace(/^(["'])(.*)\1$/, "$2");
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}
readEnvFile();
const MOCK = process.env.FIRST_TRY_MOCK === "1";
const KEY = process.env.OPENAI_API_KEY ?? "";
const MODEL = process.env.OPENAI_MODEL ?? "gpt-5";
const TOKEN_LIMIT = Number(process.env.FIRST_TRY_TOKEN_LIMIT ?? 600000);
const MAX_TURNS = 30;
if (!MOCK && KEY === "") {
  console.error("No OpenAI key yet. Open the .env file in the Kadam folder, paste your key after OPENAI_API_KEY=, save it, and run npm run first-try again.");
  process.exit(2);
}

const kadam = (...args) => {
  const run = spawnSync(process.execPath, [join(root, "dist/cli/main.js"), ...args], { encoding: "utf8", cwd: root, maxBuffer: 1 << 24 });
  return `${run.stdout}${run.stderr}`.trim();
};

// ---------------------------------------------------------------------------
// The briefs, and the checks each page must pass (the agent never sees these).

const BRIEFS = [
  {
    id: "pricing",
    title: "Pricing page with tabs",
    brief: [
      'A page titled "Plans". At the top, a big heading that says "Pricing".',
      'Under it, tabs with two tabs, Monthly and Yearly. The page starts on the Yearly tab.',
      'The Monthly tab shows "$12 a month" and a button "Start monthly".',
      'The Yearly tab shows "$120 a year" and a button "Start yearly".',
      "Give the section some padding and make it look tidy on phones too.",
    ].join("\n"),
    checks: [
      'expect "Pricing" shown',
      'expect "$120 a year" shown',
      'expect "$12 a month" hidden',
      'click "Monthly"',
      'expect "$12 a month" shown',
      'expect "Start monthly" shown',
      "expect no problems",
      "width 390",
      "expect no problems",
    ],
  },
  {
    id: "contact",
    title: "Contact form",
    brief: [
      'A page titled "Contact". A big heading that says "Contact us" and a line of gray text under it: "We answer within a day."',
      'A form with a field labelled "Name" (required), a field labelled "Email" that takes an email address (required),',
      'a larger box for a longer text labelled "Message", and a button that says "Send".',
      "Keep the form at most 480px wide.",
    ].join("\n"),
    checks: [
      'expect "Contact us" shown',
      'type "Name" "Ada"',
      'type "Email" "ada@example.com"',
      'type "Message" "Hello there"',
      'expect "Send" shown',
      "expect no problems",
      "width 390",
      "expect no problems",
    ],
  },
  {
    id: "shop",
    title: "Shop page with a cart counter and a dialog",
    brief: [
      'A page titled "Corner Shop". A navigation bar with the text "Corner Shop", a counter that shows only the number of items in the cart (it starts at 0),',
      'and a button "Checkout" that opens a dialog.',
      'Below, two product cards side by side: "Apples" with a button "Add apples", and "Pears" with a button "Add pears". Each button adds 1 to the counter.',
      'The dialog has a heading "Checkout" and a button "Place order" that closes the dialog.',
    ].join("\n"),
    checks: [
      'expect "0" shown',
      'click "Add apples"',
      'expect "1" shown',
      'click "Add pears"',
      'expect "2" shown',
      'click "Checkout"',
      'expect "Place order" shown',
      "press Escape",
      'expect "Place order" hidden',
      "expect no problems",
    ],
  },
  {
    id: "todo",
    title: "Todo app with search",
    brief: [
      'A page titled "Todos" with a big heading "My todos".',
      'A text box labelled "New todo" and a button "Add" that adds what was typed to the list of todos.',
      'Each todo shows its text and a button "Remove" that removes that todo. When there are no todos, show "Nothing to do".',
      'A search box labelled "Search": the list shows only the todos that contain the words typed into it.',
      "The todos are kept when the page is opened again.",
    ].join("\n"),
    checks: [
      'expect "Nothing to do" shown',
      'type "New todo" "Buy milk"',
      'click "Add"',
      'expect "Buy milk" shown',
      'expect "Nothing to do" hidden',
      'click "Remove"',
      'expect "Buy milk" hidden',
      'expect "Nothing to do" shown',
      'type "New todo" "Buy milk"',
      'click "Add"',
      'type "New todo" "Walk dog"',
      'click "Add"',
      'type "Search" "milk"',
      'expect "Buy milk" shown',
      'expect "Walk dog" hidden',
      "open /",
      'expect "Walk dog" shown',
      "expect no problems",
    ],
  },
  {
    id: "order",
    title: "Shop that sends an order to its backend",
    brief: [
      'A page titled "Corner Shop" with a big heading "Corner Shop".',
      'It loads its products from "/api/products"; each product has a name (text) and a price (a number). Show each product\'s name and price.',
      'While they load, show "Loading products"; when there are none, "No products"; if loading fails, "Products could not load".',
      'A line shows how many items are in the order, like "0 items", starting at 0, and a button "Add one" adds 1 to it.',
      'A button "Place order" sends the number of items to "/api/orders" (as count). When that works, show "Thanks, order placed"; when it fails, show "Order failed".',
      "While you try the page with kadam_drive, a stand-in backend answers GET /api/products and POST /api/orders.",
    ].join("\n"),
    api: {
      "GET /api/products": [{ name: "Apples", price: 3 }, { name: "Pears", price: 4 }],
      "POST /api/orders": { status: 201, body: { ok: true } },
    },
    checks: [
      'expect "Apples" shown',
      'expect "Pears" shown',
      'expect "0 items" shown',
      'click "Add one"',
      'click "Add one"',
      'expect "2 items" shown',
      'click "Place order"',
      'expect "Thanks, order placed" shown',
      'expect "Order failed" hidden',
      "expect no problems",
    ],
  },
];

// ---------------------------------------------------------------------------
// The tools the agent has: files in its project, and the kadam commands.

const TOOLS = [
  ["write_file", "Write a file in the project (pages/home.kdm, components.kdm, checks/*.check).", { path: { type: "string" }, content: { type: "string" } }, ["path", "content"]],
  ["read_file", "Read a file in the project.", { path: { type: "string" } }, ["path"]],
  ["kadam_reference", "Every Kadam sentence of one topic.", { topic: { type: "string", enum: ["page", "layout", "style", "motion", "content", "forms", "behaviour"] } }, ["topic"]],
  ["kadam_check", "Build the project; errors and warnings with suggested fixes.", {}, []],
  ["kadam_fix", "Apply fix 1 of every fixable problem; says what changed.", {}, []],
  ["kadam_outline", "Each page's element handles, kinds, words and actions.", {}, []],
  ["kadam_drive", 'Use the built page in a hidden browser: steps separated by ";" such as click x; type x "words"; press Escape; width 390; check; expect x says "..."', { steps: { type: "string" } }, ["steps"]],
  ["done", "Say the page is finished.", { summary: { type: "string" } }, []],
].map(([name, description, properties, required]) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } } }));

function inside(project, path) {
  const full = resolve(project, String(path ?? ""));
  if (!full.startsWith(`${project}/`) || /(^|\/)\.\.(\/|$)/.test(String(path))) return null;
  return full;
}

function runTool(project, name, args, log) {
  switch (name) {
    case "write_file": {
      const full = inside(project, args.path);
      if (full === null || !/\.(kdm|check|json)$/.test(full)) return "you can write .kdm, .check and kadam.json files inside the project only";
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, String(args.content ?? ""));
      return `wrote ${relative(project, full)}`;
    }
    case "read_file": {
      const full = inside(project, args.path);
      return full !== null && existsSync(full) ? readFileSync(full, "utf8") : `no file ${args.path}`;
    }
    case "kadam_reference": return kadam("explain", "--agent", String(args.topic ?? ""));
    case "kadam_check": {
      const out = kadam("check", "--project", project);
      log.checks.push(out);
      return out;
    }
    case "kadam_fix": return kadam("fix", project, "--first");
    case "kadam_outline": return kadam("outline", project);
    case "kadam_drive": return kadam("drive", project, "--do", String(args.steps ?? "check"));
    case "done": return "ok";
    default: return `no tool ${name}`;
  }
}

// ---------------------------------------------------------------------------
// The model: OpenAI's chat completions, or a scripted stand-in.

async function callModel(messages) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ model: MODEL, messages, tools: TOOLS, tool_choice: "auto" }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`OpenAI said ${response.status}: ${body.error?.message ?? "no message"}`);
  return { message: body.choices[0].message, usage: body.usage ?? {} };
}

/** A stand-in that writes a known page in two tries, to test everything but the API. */
function mockModel(briefId) {
  const pages = {
    pricing: 'kadam 0.4\n\nThe page is called "Plans".\n\nPricing section:\n    It has 48px padding.\n    A big heading says "Pricing".\n    Plans tabs:\n        It starts on the yearly tab.\n        Monthly tab:\n            Text says "$12 a month".\n            A button says "Start monthly".\n        Yearly tab:\n            Text says "$120 a year".\n            A button says "Start yearly".\n',
    contact: 'kadam 0.4\n\nThe page is called "Contact".\n\nContact section:\n    It has 48px padding.\n    A big heading says "Contact us".\n    Gray text says "We answer within a day."\n    A form:\n        It is at most 480px wide.\n        It sends to "https://example.com/contact".\n        An input labelled "Name". It is required.\n        An email input labelled "Email". It is required.\n        A text area labelled "Message".\n        A button says "Send".\n',
    todo: "kadam 0.4\n\nThe page is called \"Todos\".\n\nTodo panel:\n    It has 32px padding.\n    It remembers todos, a list where each todo has a title as text, kept across visits.\n    It remembers query, a text that starts as \"\".\n    When there are none, it shows the empty note.\n    A big heading says \"My todos\".\n    An input labelled \"New todo\".\n    A button says \"Add\". When clicked, add the words of the new todo field to todos.\n    A search input labelled \"Search\". Its words go into query.\n    Empty note:\n        Text says \"Nothing to do\".\n    For each todo in todos:\n        Only where the title of todo contains query.\n        Side by side with 8px gap:\n            Text says \"{title}\".\n            A button says \"Remove\". When clicked, remove this todo.\n",
    order: "kadam 0.4\n\nThe page is called \"Corner Shop\".\n\nShop section:\n    It has 32px padding.\n    It remembers count, a number that starts as 0.\n    A big heading says \"Corner Shop\".\n    Products:\n        It loads products from \"/api/products\".\n        Each product has a name as text and a price as a number.\n        While loading, it shows the loading note.\n        When there are none, it shows the empty note.\n        When loading fails, it shows the error note.\n        Loading note:\n            Text says \"Loading products\".\n        Empty note:\n            Text says \"No products\".\n        Error note:\n            Text says \"Products could not load\".\n        For each product in products:\n            Text says \"{name}, ${price}\".\n    Text says \"{count} items\".\n    A button says \"Add one\". When clicked, add 1 to count.\n    A button says \"Place order\". When clicked, send count to \"/api/orders\". When it is sent, it shows the thanks note. When sending fails, it shows the sorry note.\n    Thanks note:\n        Text says \"Thanks, order placed\".\n    Sorry note:\n        Text says \"Order failed\".\n",
    shop: 'kadam 0.4\n\nThe page is called "Corner Shop".\n\nNav bar:\n    It remembers count, a number that starts as 0.\n    Text says "Corner Shop". The text is bold.\n    Text says "0". The text shows count of nav1. It is on the right.\n    A button says "Checkout". When clicked, it opens the checkout dialog.\n\nProducts section:\n    It has 48px padding.\n    In 2 columns with 16px gap:\n        A card:\n            A heading says "Apples".\n            A button says "Add apples". When clicked, add 1 to count of nav1.\n        A card:\n            A heading says "Pears".\n            A button says "Add pears". When clicked, add 1 to count of nav1.\n\nCheckout dialog, a dialog:\n    A heading says "Checkout".\n    A button says "Place order". When clicked, close the dialog.\n',
  };
  const steps = [
    { name: "write_file", args: { path: "pages/home.kdm", content: pages[briefId].replace("A big heading", "A big blck heading") } },
    { name: "kadam_check", args: {} },
    { name: "kadam_fix", args: {} },
    { name: "kadam_check", args: {} },
    { name: "kadam_drive", args: { steps: "check" } },
    { name: "done", args: { summary: "built it" } },
  ];
  let at = 0;
  return async () => {
    const step = steps[at++] ?? steps.at(-1);
    return {
      message: { role: "assistant", content: null, tool_calls: [{ id: `call${at}`, type: "function", function: { name: step.name, arguments: JSON.stringify(step.args) } }] },
      usage: { prompt_tokens: 0, completion_tokens: 0 },
    };
  };
}

// ---------------------------------------------------------------------------
// One brief, start to finish.

const SYSTEM = (reference) => [
  "You build websites in Kadam, a language you have not used before. Everything you know about it is below.",
  "Work in the project with the tools: write pages/home.kdm, run kadam_check, fix what it reports (kadam_fix applies suggested fixes), and use kadam_drive to try the page in a browser instead of guessing.",
  "Read a topic with kadam_reference when you need sentences the core does not show. When the page does what the brief asks and kadam_check is clean, call done.",
  "",
  reference,
].join("\n");

async function runBrief(spec, reference, budget) {
  const project = join(root, "bench/first-try-runs", spec.id);
  rmSync(project, { recursive: true, force: true });
  mkdirSync(join(project, "pages"), { recursive: true });
  // D-56: a stand-in backend for the briefs that talk to one (checks/api.json).
  if (spec.api !== undefined) {
    mkdirSync(join(project, "checks"), { recursive: true });
    writeFileSync(join(project, "checks/api.json"), `${JSON.stringify(spec.api, null, 2)}\n`);
  }
  const log = { checks: [], tools: [], promptTokens: 0, completionTokens: 0, turns: 0, finished: false, stopped: null };
  const model = MOCK ? mockModel(spec.id) : callModel;
  const messages = [{ role: "system", content: SYSTEM(reference) }, { role: "user", content: spec.brief }];
  while (log.turns < MAX_TURNS) {
    if (budget.used >= TOKEN_LIMIT) {
      log.stopped = `the token limit (${TOKEN_LIMIT}) was reached`;
      break;
    }
    log.turns += 1;
    const { message, usage } = await model(messages);
    log.promptTokens += usage.prompt_tokens ?? 0;
    log.completionTokens += usage.completion_tokens ?? 0;
    budget.used += (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0);
    messages.push(message);
    const calls = message.tool_calls ?? [];
    if (calls.length === 0) {
      // A turn with only words: remind it to finish with the tools.
      messages.push({ role: "user", content: "Use the tools to build and check the page, then call done." });
      continue;
    }
    for (const call of calls) {
      let args = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = {};
      }
      const output = runTool(project, call.function.name, args, log);
      log.tools.push(call.function.name);
      messages.push({ role: "tool", tool_call_id: call.id, content: output.slice(0, 8000) });
      if (call.function.name === "done") log.finished = true;
    }
    if (log.finished) break;
  }
  if (!log.finished && log.stopped === null) log.stopped = `it did not finish in ${MAX_TURNS} turns`;
  // The judge: the build, then the saved checks it never saw.
  const final = kadam("check", "--project", project);
  mkdirSync(join(project, "checks"), { recursive: true });
  writeFileSync(join(project, "checks/brief.check"), `${spec.checks.join("\n")}\n`);
  const judged = /is valid/.test(final) ? kadam("test", project) : "not run: the page does not build";
  return { spec, log, final, judged, valid: /is valid/.test(final), passed: /all passed/.test(judged), source: readSource(project) };
}

function readSource(project) {
  const pages = join(project, "pages");
  return existsSync(pages) ? readdirSync(pages).filter((name) => name.endsWith(".kdm")).map((name) => `// pages/${name}\n${readFileSync(join(pages, name), "utf8")}`).join("\n") : "";
}

/** The errors the agent met, once each: what Kadam did not take on the first try. */
function mistakes(checks) {
  const seen = new Map();
  for (const out of checks) {
    for (const match of out.matchAll(/^(error|warning)\[(KDM\d+)\]: (.+)\n(?:.*\n){2}\s*\|?\s*\d* \| (.+)$/gm)) {
      const key = `${match[2]} ${match[3]}`;
      if (!seen.has(key)) seen.set(key, { severity: match[1], code: match[2], message: match[3], line: match[4].trim() });
    }
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------------------

const build = spawnSync("npm", ["run", "-s", "build"], { cwd: root, encoding: "utf8" });
if (build.status !== 0) {
  console.error(build.stdout, build.stderr);
  process.exit(1);
}
const reference = kadam("explain", "--agent");
const budget = { used: 0 };
const results = [];
for (const spec of BRIEFS) {
  console.log(`${spec.title}: working...`);
  results.push(await runBrief(spec, reference, budget));
  const last = results.at(-1);
  console.log(`  ${last.passed ? "passed" : last.valid ? "builds, but the checks failed" : "does not build"} in ${last.log.turns} turns, ${last.log.checks.length} checks, ${last.log.promptTokens + last.log.completionTokens} tokens`);
}

const lines = [
  "# First-try test",
  "",
  `Model: ${MOCK ? "scripted stand-in (FIRST_TRY_MOCK=1)" : MODEL}. Run on ${new Date().toISOString().slice(0, 10)}. Tokens are as OpenAI counted them.`,
  "The agent had only the core reference (`kadam explain --agent`) and the kadam tools; each page was then judged by saved checks it never saw.",
  "",
  "| Page | Builds | Checks pass | Turns | kadam check runs | Input tokens | Output tokens |",
  "| --- | --- | --- | --: | --: | --: | --: |",
  ...results.map((r) => `| ${r.spec.title} | ${r.valid ? "yes" : "no"} | ${r.passed ? "yes" : "no"} | ${r.log.turns} | ${r.log.checks.length} | ${r.log.promptTokens} | ${r.log.completionTokens} |`),
  "",
];
for (const r of results) {
  const met = mistakes(r.log.checks);
  lines.push(`## ${r.spec.title}`, "", "Brief:", "", ...r.spec.brief.split("\n").map((line) => `> ${line}`), "");
  if (r.log.stopped !== null) lines.push(`Stopped: ${r.log.stopped}.`, "");
  lines.push(`Tools used, in order: ${r.log.tools.join(", ") || "none"}.`, "");
  lines.push(met.length === 0 ? "Kadam reported nothing: the first page it wrote was valid." : "What Kadam did not take, the first time each came up:", "");
  for (const m of met) lines.push(`- ${m.severity} ${m.code}: ${m.message}  \n  \`${m.line}\``);
  lines.push("", "The saved checks:", "", "```text", r.judged, "```", "", "The page it wrote:", "", "```kdm", r.source.trim(), "```", "");
}
writeFileSync(join(root, "bench/FIRST-TRY.md"), `${lines.join("\n")}\n`);
console.log(`\nDone: ${budget.used} tokens in all. The report is bench/FIRST-TRY.md.`);
