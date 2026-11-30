import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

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
