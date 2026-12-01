import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compileProject, libraryComponentNames } from "../dist/compiler/project.js";
import { outlinePage } from "../dist/compiler/outline.js";
import { AGENT_TOPICS, agentReference, agentTopic } from "../dist/cli/agent-reference.js";
import { findChrome } from "../dist/drive/chrome.js";
import { splitCommand } from "../dist/drive/session.js";
import { STATEMENT_TEMPLATES } from "../dist/core/parser/registry.js";

// D-53: tools that make Kadam cheap for coding agents.

const root = fileURLToPath(new URL("..", import.meta.url));
const kadam = (...args) => spawnSync(process.execPath, [`${root}dist/cli/main.js`, ...args], { encoding: "utf8", cwd: root });

test("kadam explain --agent: a small core, and every sentence in exactly one topic", () => {
  const text = agentReference();
  assert.ok(text.length < 4000, `the core is ${text.length} characters; keep it under 1,000 tokens`);
  for (const name of libraryComponentNames()) assert.ok(text.includes(name), `names ${name}`);
  assert.match(text, /kadam check/);
  assert.match(text, /kadam drive/);
  assert.equal(kadam("explain", "--agent").stdout, text);
  const topics = AGENT_TOPICS.map((topic) => agentTopic(topic));
  for (const template of STATEMENT_TEMPLATES.filter((t) => t.id !== "kind" && (t.examples ?? []).length > 0)) {
    const example = template.examples[0].charAt(0).toUpperCase() + template.examples[0].slice(1);
    assert.equal(topics.filter((topic) => topic.includes(example)).length, 1, `${template.id} is in one topic`);
  }
  assert.equal(kadam("explain", "--agent", "layout").stdout, agentTopic("layout"));
  assert.equal(kadam("explain", "--agent", "colours").status, 2);
});

test("kadam outline: names, kinds, what things say and do, and lists folded", () => {
  const result = compileProject({ projectRoot: `${root}examples/showcase/fernwood` });
  const outline = outlinePage(result.pages[0]);
  assert.match(outline, /^\/ "Fernwood"$/m);
  assert.match(outline, /^    navLink2 link "Journal" -> \/$/m);
  assert.match(outline, /^    heading1 h1 "Slow journeys to the edges of the map"$/m);
  assert.match(outline, /^      \+5 more like it: "Kyoto", "Atacama", "Norway", "Patagonia", "Morocco"$/m);
  assert.match(outline, /^      field1 field "Email address" \(email\)$/m);
  assert.ok(outline.length < 2000, `the outline is ${outline.length} characters`);
  const dashboard = compileProject({ projectRoot: `${root}examples/reference/dashboard` });
  assert.match(outlinePage(dashboard.pages[0]), /inviteButton button "Invite" \(on click: open inviteDialog\)/);
  assert.equal(kadam("outline", "examples/showcase/fernwood").stdout, `${outline}\n`);
});

test("drive commands split on spaces and keep quoted words", () => {
  assert.deepEqual(splitCommand('type email "me@x.com"'), ["type", "email", "me@x.com"]);
  assert.deepEqual(splitCommand('type note "say \\"hi\\""'), ["type", "note", 'say "hi"']);
});

test("kadam drive: by name, with what changed and what the source expected", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const run = kadam("drive", "examples/reference/dashboard", "--do", 'click inviteButton; type inviteEmail "sam@example.com"; press Escape; click settingsLink; click missing; width 390; check');
  const out = run.stdout;
  assert.match(out, /> open \/\n  opened \/ "Overview"\n/);
  assert.match(out, /> click inviteButton\n  dialog inviteDialog opened\n  shown: inviteDialog\n  focus on inviteEmail\n  as the source says \(open inviteDialog\)/);
  assert.match(out, /> type inviteEmail "sam@example.com"\n  inviteEmail is now "sam@example.com"/);
  assert.match(out, /> press Escape\n  dialog inviteDialog closed\n  hidden: inviteDialog\n  focus on inviteButton/);
  assert.match(out, /settingsLink opens https:\/\/example\.com\/settings \(another site; not followed\)/);
  assert.match(out, /nothing on \/ is called "missing"/);
  assert.match(out, /no problems on \/ at 390px/);
  assert.equal(run.status, 1, "an unknown name fails the run");
});

test("kadam drive check: stretched pictures, cut-off text and overlapping text", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const out = kadam("drive", "test/fixtures/drive-problems", "--do", "check").stdout;
  assert.match(out, /problem: image1 is stretched \(drawn 4\.00 wide per tall, the picture is 1\.50\)/);
  assert.match(out, /problem: text1's text is cut off by tiny1/);
  assert.match(out, /problem: heading1 overlaps badge1/);
});

test("kadam drive: a form says why it is not sent, and nothing leaves the site", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const run = kadam("drive", "examples/showcase/fieldnotes", "--do", 'open /contact/; click button1; type field1 "Ada"; type field2 "ada@example.com"; type textArea1 "A message that is long enough to send."; click button1; check');
  const out = run.stdout;
  assert.match(out, /> click button1\n  focus on field1\n  not sent: field1 \(.+\), field2 \(Enter an email address like you@example\.com\), textArea1 \(.+\)/);
  assert.match(out, /it tried to open POST https:\/\/example\.com\/contact \(another site; stopped\)/);
  assert.match(out, /no problems on \/contact\/ at 1280px/);
});

test("kadam drive: words that change in place, and typing several words", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const out = kadam("drive", "examples/showcase/pantry", "--do", "click button5; click button6; click button3; click button1; type field1 12 Elm St").stdout;
  assert.match(out, /> click button5\n  text2 now says "1"/);
  assert.match(out, /> click button6\n  text2 now says "2"/);
  assert.match(out, /> click button3\n  hidden: veg1\n/);
  assert.match(out, /field1 is now "12 Elm St"/);
});

test("saved checks: steps in quotes split right, and comments and blank lines are skipped", async () => {
  const { splitQuoted } = await import("../dist/drive/session.js");
  const { readChecks } = await import("../dist/drive/checks.js");
  assert.deepEqual(splitQuoted('type "Address" "12 Elm St"'), [{ text: "type", quoted: false }, { text: "Address", quoted: true }, { text: "12 Elm St", quoted: true }]);
  const [cart, shop] = readChecks(`${root}examples/showcase/pantry`);
  assert.equal(cart.path, "checks/cart.check");
  assert.deepEqual(cart.steps[0], { line: 2, text: 'expect "0" shown' });
  assert.ok(shop.steps.every((step) => !step.text.startsWith("#")));
});

test("kadam drive expect: ok, or what it found; a thing by its words", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const run = kadam("drive", "examples/showcase/pantry", "--do", 'click "Add"; click button5; expect text2 says "1"; expect text2 says "3"; click "Checkout"; expect checkoutDialog1 open; type "Address" "12 Elm"; expect field1 is "12 Elm"; expect no problems');
  const out = run.stdout;
  assert.match(out, /several things say "Add": button5, button6, button7; use one of those names/);
  assert.match(out, /> expect text2 says "1"\n  ok/);
  assert.match(out, /> expect text2 says "3"\n  problem: expected text2 to say "3", but it says "1"/);
  assert.match(out, /> expect checkoutDialog1 open\n  ok/);
  assert.match(out, /> expect field1 is "12 Elm"\n  ok/);
  // With the dialog open, the page behind it is not reported as covered.
  assert.match(out, /> expect no problems\n  ok/);
  assert.equal(run.status, 1);
});

test("kadam test: one line when the saved checks pass; the failing step when one does not", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const pass = kadam("test", "examples/showcase/pantry");
  assert.equal(pass.stdout, "kadam test: 2 checks, 16 expectations, all passed\n");
  assert.equal(pass.status, 0);
  const dir = mkdtempSync(join(tmpdir(), "kadam-test-"));
  cpSync(`${root}examples/showcase/pantry`, dir, { recursive: true });
  const page = join(dir, "pages/home.kdm");
  writeFileSync(page, readFileSync(page, "utf8").replace('says "Fruit". When clicked, it shows the fruit list and hides the veg list.', 'says "Fruit". When clicked, it shows the fruit list.'));
  const fail = kadam("test", dir);
  assert.equal(fail.stdout, "checks/shop.check:4: expect veg1 hidden\n  problem: expected veg1 to be hidden, but it is shown\nkadam test: 1 of 2 checks failed\n");
  assert.equal(fail.status, 1);
});

test("kadam drive and kadam test with tabs: a tab is clicked through its button and said once", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, () => {
  const out = kadam("drive", "test/fixtures/tabs-site", "--do", 'click "Monthly"; press End; expect team1 selected').stdout;
  assert.match(out, /> click "Monthly"\n  monthly1 is selected\n  focus on monthly1\n  as the source says \(show monthly1\)/);
  assert.match(out, /> press End\n  team1 is selected\n  focus on team1\n/);
  assert.match(out, /> expect team1 selected\n  ok/);
  assert.equal(kadam("test", "test/fixtures/tabs-site").stdout, "kadam test: 1 check, 8 expectations, all passed\n");
});
