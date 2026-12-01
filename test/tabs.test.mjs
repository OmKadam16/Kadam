import { test } from "node:test";
import assert from "node:assert/strict";

import { parseText } from "../dist/core/parser/parser.js";
import { compileText } from "../dist/compiler/compile.js";
import { compileProject } from "../dist/compiler/project.js";
import { outlinePage } from "../dist/compiler/outline.js";

// D-55: tabs.

const prose = (text) => parseText("home.kdm", `kadam 0.4\n\n${text}\n`, { validate: false }).prose;
const page = (text) => compileText("home.kdm", `kadam 0.4\n\n${text}\n`);
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const html = (result) => String(result.files.find((f) => f.path === "index.html").contents);
const TABS = 'Plans tabs:\n    Monthly tab:\n        Text says "$12".\n    Yearly tab:\n        Text says "$120".';

test("a header ending in tabs holds tabs labelled by their headers' words", () => {
  const text = prose(TABS).text;
  assert.match(text, /plans1 \{\n {8}a tab group/);
  assert.match(text, /monthly1 \{\n {12}a tab\n {12}the label says "Monthly"/);
  assert.match(text, /yearly1 \{\n {12}a tab\n {12}the label says "Yearly"/);
});

test("it starts on a tab by its header words; the tabs can be pills", () => {
  const text = prose(TABS.replace("Plans tabs:\n", "Plans tabs:\n    It starts on the yearly tab.\n    The tabs are pills.\n")).text;
  assert.match(text, /it starts on "yearly1"/);
  assert.match(text, /the tabs are pills/);
});

test("the WAI-ARIA tabs pattern, with the first tab selected", () => {
  const result = page(TABS);
  assert.deepEqual(errors(result), []);
  const out = html(result);
  assert.match(out, /<div class="kdm-tablist" role="tablist">/);
  assert.match(out, /<button class="kdm-tab" type="button" role="tab" id="home-monthly1-tab" aria-controls="home-monthly1-panel" aria-selected="true" tabindex="0">Monthly<\/button>/);
  assert.match(out, /aria-selected="false" tabindex="-1">Yearly<\/button>/);
  assert.match(out, /id="home-monthly1-panel" role="tabpanel" aria-labelledby="home-monthly1-tab" tabindex="0">/);
  assert.match(out, /id="home-yearly1-panel" role="tabpanel" aria-labelledby="home-yearly1-tab" tabindex="0" hidden>/);
  const js = String(result.files.find((f) => f.path.endsWith(".js")).contents);
  assert.match(js, /const tabGroups = \["home-plans1"\];/);
  const noscript = String(result.files.find((f) => f.path.endsWith(".noscript.css")).contents);
  assert.match(noscript, /\.kdm-tablist \{\n  display: none !important;/);
});

test("the outline shows tabs, their labels and the selected one", () => {
  const result = page(TABS.replace("Plans tabs:\n", "Plans tabs:\n    It starts on the yearly tab.\n"));
  const outline = outlinePage(result.page);
  assert.match(outline, /plans1 tabs\n {4}monthly1 tab "Monthly"\n/);
  assert.match(outline, /yearly1 tab "Yearly" \(selected\)/);
});

test("tabs used wrongly: one tab, a tab alone, other things in a tab group, a tab that is not there", () => {
  assert.match(errors(page('Plans tabs:\n    Monthly tab:\n        Text says "a".'))[0], /has one tab; a tab group needs two or more/);
  assert.match(errors(page('Monthly tab:\n    Text says "a".'))[0], /is a tab outside a tab group/);
  assert.match(errors(page(TABS.replace("Plans tabs:\n", 'Plans tabs:\n    Text says "loose".\n')))[0], /a tab group holds tabs, not a paragraph/);
  assert.match(errors(page(TABS.replace("Plans tabs:\n", "Plans tabs:\n    It starts on the weekly tab.\n")))[0], /nothing on this page is called "weekly tab"/);
});

test("block form: a tab group and tabs with labels; the tabs fixture builds", () => {
  const result = compileText("t.kdm", 'kadam 0.3\n\npage "T" {\n    plans {\n        a tab group\n        it starts on "b"\n        first {\n            a tab\n            the label says "A"\n        }\n        b {\n            a tab\n            the label says "B"\n        }\n    }\n}\n');
  assert.deepEqual(errors(result), []);
  assert.match(html(result), /aria-selected="true" tabindex="0">B<\/button>/);
  assert.match(errors(compileText("t.kdm", 'kadam 0.3\n\npage "T" {\n    plans {\n        a tab group\n        first {\n            a tab\n        }\n        b {\n            a tab\n            the label says "B"\n        }\n    }\n}\n'))[0], /requires a label/);
  assert.deepEqual(errors(compileProject({ projectRoot: "test/fixtures/tabs-site" })), []);
});

test("a header called Tabs that holds no tabs is a box, as it was before tabs", () => {
  const result = page('Tabs, side by side with 32px gap:\n    Text says "Adoption".\n    Text says "Retention".');
  assert.deepEqual(errors(result), []);
  assert.match(prose('Tabs:\n    Text says "a".').text, /tabs1 \{\n {8}a container/);
});
