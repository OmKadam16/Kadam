import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { compileText } from "../dist/compiler/compile.js";
import { compileProject } from "../dist/compiler/project.js";

// D-58 parts B and C.

const page = (text) => compileText("home.kdm", `kadam 0.4\n\n${text}\n`);
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const css = (result) => String(result.files.find((f) => f.path.endsWith("home.css"))?.contents ?? "");
function site(files) {
  const root = mkdtempSync(join(tmpdir(), "kadam-patterns-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return compileProject({ projectRoot: root });
}

test("B: a component with parts keeps its own state in each use", () => {
  const result = site({
    "components.kdm": 'kadam 0.4\n\nA Counter is a card with a ___ title:\n    It remembers count, a number that starts as 0.\n    Text says "{count} clicks".\n    A button says "Add one". When clicked, add 1 to count.\n',
    "pages/home.kdm": 'kadam 0.4\n\nA Counter with the title "Apples".\nA Counter with the title "Pears".\n',
  });
  assert.deepEqual(errors(result), []);
  const js = String(result.files.find((f) => f.path === "assets/kadam.home.js").contents);
  assert.match(js, /\["home-counter1-counter1\.count",0\]/);
  assert.match(js, /\["home-counter2-counter1\.count",0\]/);
});

test("B: a part named in each copy means the one in the same copy", () => {
  const result = site({
    "components.kdm": 'kadam 0.4\n\nA Disclosure is a card with a ___ title:\n    A button says "Show more". When clicked, it shows and hides the details.\n    Details:\n        It starts hidden.\n        Text says "More".\n',
    "pages/home.kdm": 'kadam 0.4\n\nA Disclosure with the title "One".\nA Disclosure with the title "Two".\n',
  });
  assert.deepEqual(errors(result), []);
  const js = String(result.files.find((f) => f.path === "assets/kadam.home.js").contents);
  assert.match(js, /\["home-disclosure1-button1","click",\[\["flip","home-disclosure1-details1"\]\]\]/);
  assert.match(js, /\["home-disclosure2-button1","click",\[\["flip","home-disclosure2-details1"\]\]\]/);
});

test("C: the rest of CSS, one sentence each", () => {
  const result = page([
    "A card:",
    "    Its changes ease out.",
    "    It has 800px perspective.",
    "    The background is a conic gradient of red, yellow and blue.",
    "    The scrollbar is gray.",
    "    In high contrast mode, it has a 2px black border.",
    '    Text says "Long words". The words are spaced by 4px. Long words break with hyphens. The text is in 2 columns. The underline is 2px thick. It cannot be selected.',
    '    A button says "Hi". It ignores the mouse. It wiggles forever.',
    "In 3 columns:",
    "    Its rows are 200px tall.",
    "    A card:",
    "        It spans 2 rows. It comes first.",
    '        Text says "a".',
  ].join("\n"));
  assert.deepEqual(errors(result), []);
  const out = css(result);
  for (const piece of ["transition-timing-function: ease-out", "perspective: 800px", "conic-gradient(", "scrollbar-color:", "@media (prefers-contrast: more)", "word-spacing: 4px", "hyphens: auto", "columns: 2", "text-decoration-thickness: 2px", "user-select: none", "pointer-events: none", "kdm-loop-wiggle", "grid-auto-rows: 200px", "grid-row: span 2", "order: -1"]) {
    assert.ok(out.includes(piece), piece);
  }
});

test("C: a carousel and a dropdown from a header", () => {
  const result = page('Photos, a carousel:\n    A card:\n        Text says "One".\n    A card:\n        Text says "Two".\nAccount, a dropdown:\n    A link says "Profile". It goes to "/profile".');
  assert.deepEqual(errors(result), []);
  const js = String(result.files.find((f) => f.path.endsWith(".js")).contents);
  assert.match(js, /\["scroll","home-photosSlides1",1\]/);
  assert.match(js, /\["scroll","home-photosSlides1",-1\]/);
  assert.match(js, /\["flip","home-accountMenu1"\]/);
  assert.match(css(result), /flex: 0 0 80%;\n  scroll-snap-align: start;/);
  assert.match(css(result), /top: calc\(100% \+ 4px\);/);
});
