import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { compileText } from "../dist/compiler/compile.js";
import { compileProject, libraryComponentNames } from "../dist/compiler/project.js";

// D-52: closing the gap with HTML and CSS.

const page = (body) => compileText("home.kdm", `kadam 0.4\n\n${body}\n`);
const html = (result) => String(result.files.find((f) => f.path === "index.html")?.contents ?? "");
const css = (result) => String(result.files.find((f) => f.path === "assets/kadam.home.css")?.contents ?? "");
const base = (result) => String(result.files.find((f) => f.path === "assets/kadam.css")?.contents ?? "");
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);

test("inline words: raised, lowered, small, keys, abbreviations, dates and line breaks", () => {
  const result = page('Text says "H2O at 100 C. Press Esc. CSS on 3 May.\\nNext line." The words "2" are lowered. The words "100 C" are small. The word "Esc" is a key. The words "CSS" stand for "Cascading Style Sheets". The words "3 May" are the date "2026-05-03".');
  assert.deepEqual(errors(result), []);
  assert.match(html(result), /H<sub>2<\/sub>O at <small>100 C<\/small>\. Press <kbd class="kdm-inline-key">Esc<\/kbd>\. <abbr title="Cascading Style Sheets">CSS<\/abbr> on <time datetime="2026-05-03">3 May<\/time>\.<br>Next line\./);
  assert.match(base(result), /\.kdm-inline-key \{/);
  assert.match(errors(page('Text says "3 May". The words "3 May" are the date "May 3rd".'))[0] ?? "", /is not a date or time/);
});

test("a quote, a figure, a definition list, a progress bar and a slider", () => {
  const result = page([
    'A quote says "We stayed for the people." It is by "Maya".',
    'A picture of Kyoto shows "assets/kyoto.svg". The caption says "Kyoto at dusk".',
    "Facts, a definition list:",
    '    A term says "Length".',
    '    A definition says "6 days".',
    'A progress bar labelled "Filling up". It shows 9 of 12.',
    'A slider labelled "Budget". It goes from 50 to 500. It starts at 150. It moves in steps of 10.',
    'An input labelled "Colour". It accepts colors.',
    'An input labelled "Photo". It accepts files.',
  ].join("\n"));
  assert.deepEqual(errors(result).filter((m) => !m.includes("kyoto.svg")), []);
});

test("the new elements write the right HTML", () => {
  const result = compileText("home.kdm", [
    "kadam 0.4", "",
    'A quote says "We stayed for the people." It is by "Maya".',
    "Facts, a definition list:",
    '    A term says "Length".',
    '    A definition says "6 days".',
    'A progress bar labelled "Filling up". It shows 40%.',
    'A slider labelled "Budget". It goes from 0 to 10. It moves in steps of 0.5.',
    'A button says "Copy". Its tooltip says "Copies the address".',
    "",
  ].join("\n"));
  assert.deepEqual(errors(result), []);
  const out = html(result);
  assert.match(out, /<figure class="[^"]*kdm-kind-quote"[^>]*>\n\s*<blockquote class="kdm-quote-text"><p>We stayed for the people\.<\/p><\/blockquote>\n\s*<figcaption class="kdm-quote-source">Maya<\/figcaption>/);
  assert.match(out, /<dl [^>]*>\n\s*<dt [^>]*>Length<\/dt>\n\s*<dd [^>]*>6 days<\/dd>/);
  assert.match(out, /<label class="kdm-field-label" for="home-progress1-input">Filling up<\/label>\n\s*<progress class="kdm-progress" id="home-progress1-input" max="100" value="40">40%<\/progress>/);
  assert.match(out, /<input class="kdm-slider" id="home-slider1-input" type="range" min="0" max="10" value="5" step="0.5" name="slider1">/);
  assert.match(out, /<button [^>]*aria-describedby="home-button1-tip"[^>]*>Copy<span class="kdm-tooltip" id="home-button1-tip" aria-hidden="true">Copies the address<\/span><\/button>/);
  assert.match(base(result), /:hover > \.kdm-tooltip,\n:focus-visible > \.kdm-tooltip/);
});

test("the checker says what each element needs", () => {
  assert.match(errors(page('A progress bar labelled "Up".')).join(), /requires an amount/);
  assert.match(errors(page('A slider labelled "Budget". It goes from 10 to 5.')).join(), /must be more than its start/);
  assert.match(errors(page('A progress bar labelled "Up". It shows 13 of 12.')).join(), /is not a progress amount/);
  assert.match(errors(page('Facts, a definition list:\n    A term says "A".\n    Text says "B".')).join(), /holds terms and definitions/);
  assert.match(errors(page('A big heading says "Hi". Its tooltip says "x".')).join(), /a tooltip statement is not supported on a main heading/);
  assert.match(errors(page('Text says "Hi". It is by "Maya".')).join(), /an it is by statement is not supported on a paragraph/);
});

test("CSS in English: text, cursor, lists, transforms, filters, blends, placeholders and timing", () => {
  const result = page([
    'A big heading says "Hi". The text has a soft shadow. The text is balanced.',
    'Text says "1,200". The numbers are tabular. The text is in small caps. The first line is indented by 24px. The text does not wrap.',
    'A button says "No". The cursor is not allowed. Its changes take 400ms. When hovered, it gets bigger.',
    'A list:\n    The bullets are "✓".\n    An item says "One".',
    'A numbered list:\n    The numbers are small roman.\n    An item says "One".',
    'A picture of hills shows "a.svg". It is flipped horizontally. It is inverted. The hue is shifted by 90deg. It blends as multiply.',
    'A badge says "New". It is skewed by 10deg. It turns around its top left corner.',
    'An input labelled "Name". The placeholder is #6B7280.',
    'A button says "Print". When printed, it is hidden.',
  ].join("\n"));
  const sheet = css(result);
  for (const expected of ["text-shadow: 0 1px 2px rgb(0 0 0 / 0.25);", "text-wrap: balance;", "font-variant-numeric: tabular-nums;", "font-variant-caps: small-caps;",
    "text-indent: 24px;", "white-space: nowrap;", "cursor: not-allowed;", 'list-style-type: "✓ ";', "list-style-type: lower-roman;", "transform: scaleX(-1);",
    "filter: invert(100%) hue-rotate(90deg);", "mix-blend-mode: multiply;", "transform: skew(10deg);", "transform-origin: top left;", "transition-duration: 400ms;"]) {
    assert.ok(sheet.includes(expected), expected);
  }
  assert.match(sheet, /\.kdm-field-input::placeholder \{\n  color: #6b7280;/i);
  assert.match(sheet, /@media print \{\n  \.kdm-home-button2 \{\n    display: none;/);
  assert.match(errors(page('A big heading says "Hi". The cursor is a banana.')).join(), /I don't know the cursor/);
  assert.match(errors(page('A big heading says "Hi". The bullets are squares.')).join(), /a list style type statement is not supported on a main heading/);
});

test("the page scrolls smoothly; theme colours named selection and accent colour selections and controls", () => {
  const result = page('The page scrolls smoothly.\nThe selection color is #FFE08A.\nThe accent color is #2F4A3A.\nA checkbox labelled "Agree".');
  assert.deepEqual(errors(result), []);
  const sheet = css(result);
  assert.match(sheet, /@media \(prefers-reduced-motion: no-preference\) \{\n  html \{\n    scroll-behavior: smooth;/);
  assert.match(sheet, /::selection \{\n  background-color: var\(--kdm-color-selection\);/);
  assert.match(sheet, /\.kdm-checkbox-input,[\s\S]*?accent-color: var\(--kdm-color-accent\);/);
});

test("six new library components, and a component header fills its slot", () => {
  assert.deepEqual(libraryComponentNames(), ["Banner", "Card", "Feature", "FeatureGrid", "FooterColumn", "Hero", "LogoCloud", "NavBar", "PageFooter", "PricingPlan", "PricingTable", "Question", "Questions", "Quote", "Stat", "Step", "Testimonial", "TimelineEntry"]);
  const result = compileProject({ projectRoot: fileURLToPath(new URL("./fixtures/library-d52-site", import.meta.url)) });
  assert.deepEqual(result.diagnostics.map((d) => `${d.code} ${d.message}`), []);
  const out = String(result.files.find((f) => f.path === "index.html").contents);
  assert.match(out, />Trusted by</);
  assert.match(out, /<h4 [^>]*>Journeys<\/h4>[\s\S]*?>Iceland<\/a>/);
  assert.match(out, /<figcaption class="kdm-quote-source">Maya, Patagonia 2025<\/figcaption>/);
});
