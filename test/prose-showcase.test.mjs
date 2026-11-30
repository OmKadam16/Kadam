import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseText } from "../dist/core/parser/parser.js";
import { compileText } from "../dist/compiler/compile.js";
import { compileProject } from "../dist/compiler/project.js";

// The gaps a showcase page (examples/showcase/fernwood) found: fonts, images, cards, motion.

const blocks = (text) => parseText("home.kdm", `kadam 0.4\n\n${text}\n`, { validate: false }).prose.text;
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error");
const warnings = (result) => result.diagnostics.filter((d) => d.severity === "warning");
function project(files) {
  const root = mkdtempSync(join(tmpdir(), "kadam-showcase-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return compileProject({ projectRoot: root });
}
const css = (result) => String(result.files.find((f) => f.path === "assets/kadam.home.css")?.contents ?? "");

test("children appear one after another; no padding; a quote that ends with its own full stop", () => {
  assert.match(blocks("In 3 columns:\n    Its children appear one after another.\n    A card:\n        Text says \"a\"."), /its children fade in one after another/);
  assert.match(blocks("List:\n    Its children appear one by one.\n    Text says \"x\"."), /its children fade in one after another/);
  assert.match(blocks("A card:\n    It has no padding.\n    Text says \"a\"."), /it has 0 padding/);
  const quote = blocks('Text says "“We stayed for the people.”" The font is Fraunces. The text is italic.');
  assert.match(quote, /the font is "Fraunces"\n {8}the text is italic/);
});

test("a round picture is a circle; a grid lines its cards up; a nav bar wraps on phones", () => {
  assert.match(blocks('A big heading says "Hi".\nA round picture of Maya shows "assets/a.svg". It is 88px wide.'), /it is shaped like a circle[\s\S]*it keeps a square shape[\s\S]*it fills its box/);
  assert.match(blocks('In 3 columns:\n    A card:\n        Text says "a".'), /it arranges its children in 3 columns\n(?: {8}.*\n)*? {8}it stretches its children/);
  assert.doesNotMatch(blocks('In 3 columns:\n    It centers its children vertically.\n    A card:\n        Text says "a".'), /it stretches its children/);
  assert.match(blocks('Nav bar:\n    A link says "A". It goes to page "Home".'), /a navigation bar\n(?: {8}.*\n)*? {8}it wraps its children/);
});

test("a labelled field in a row takes the rest of it, and the button sits level with the input", () => {
  const out = blocks('Side by side with 12px gap:\n    An input labelled "Email". It accepts email addresses.\n    A button says "Subscribe".');
  assert.match(out, /it aligns its children to the bottom/);
  assert.doesNotMatch(out, /it stretches its children/);
  assert.match(out, /it accepts email addresses\n {12}it grows to fill the space/);
  const page = compileText("home.kdm", `kadam 0.4\n\nSide by side:\n    An input labelled "Email". It accepts email addresses.\n    A button says "Subscribe".\n`);
  const sheet = String(page.files.find((f) => f.path === "assets/kadam.home.css").contents);
  assert.match(sheet, /align-items: flex-end;/);
  assert.match(sheet, /flex-grow: 1;\n  width: auto;\n  min-width: 12rem;/);
});

test("a box's text colour is inherited, in blocks too, and the contrast check follows it", () => {
  const result = project({ "pages/home.kdm": 'kadam 0.4\n\nBand:\n    The background is #2F4A3A. The text is white.\n    A heading says "42".\n    Text says "countries".\n' });
  assert.deepEqual(errors(result), []);
  assert.deepEqual(warnings(result), [], "white on green passes");
  assert.match(css(result), /background-color: #2f4a3a;[\s\S]*?color: white;/i);
  const dark = project({ "pages/home.kdm": 'kadam 0.4\n\nBand:\n    The background is white. The text is #EEEEEE.\n    Text says "faint".\n' });
  assert.match(warnings(dark)[0]?.message ?? "", /contrast ratio of 1\.1\d:1/);
  const old = compileText("home.kdm", 'kadam 0.1\npage "Home" {\n    box1 {\n        a container\n        the text is white\n    }\n}\n');
  assert.equal(errors(old)[0]?.code, "KDM3003", "kadam 0.1 keeps its rule");
});

test("a component's parts are described by name and replace their defaults; one warning per line", () => {
  const result = project({
    "components.kdm": "kadam 0.4\n\nA Stat is a box with a ___ number and a ___ label.\nThe number is 44px. The number font is Fraunces.\nThe label is #EEEEEE.\n",
    "pages/home.kdm": 'kadam 0.4\n\nIn 2 columns:\n    A Stat with the number "42" and the label "countries".\n    A Stat with the number "12" and the label "guides".\n',
  });
  assert.deepEqual(errors(result), []);
  assert.match(css(result), /font-size: 44px;[\s\S]*font-family: "Fraunces"/);
  assert.doesNotMatch(css(result), /font-size: 32px/, "44px replaced the number's 32px default");
  const contrast = warnings(result).filter((w) => w.code === "KDM3039");
  assert.equal(contrast.length, 1, "two uses of one component: one warning");
});
