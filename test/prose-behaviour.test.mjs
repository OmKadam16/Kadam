import { test } from "node:test";
import assert from "node:assert/strict";

import { parseText } from "../dist/core/parser/parser.js";
import { compileProject } from "../dist/compiler/project.js";

// The gaps an interactive page (examples/showcase/pantry) found when written from the behaviour topic.

const translate = (text) => parseText("home.kdm", `kadam 0.4\n\n${text}\n`, { validate: false }).prose;
const blocks = (text) => translate(text).text;
const proseErrors = (text) => translate(text).diagnostics.filter((d) => d.severity === "error");

test("it is on the right: the thing sits at the end of its row", () => {
  assert.match(blocks('Nav bar:\n    Text says "Pantry".\n    Text says "Cart". It is on the right.'), /it sits at the end/);
});

test("a remembered value replaces the placeholder text", () => {
  const text = blocks('Nav bar:\n    It remembers count, a number that starts as 0.\n    Text says "0". The text shows count of nav1.');
  assert.match(text, /the text shows count of nav1/);
  assert.doesNotMatch(text, /the text says "0"/);
});

test("one click shows one thing and hides another, by the words of their headers", () => {
  const text = blocks('A button says "Fruit". When clicked, it shows the fruit panel and hides the veg panel.\nFruit panel:\n    Text says "a".\nVeg panel:\n    Text says "b".');
  assert.match(text, /when clicked, show "fruit1" and hide "veg1"/);
  // `the fruit list` still finds `Fruit panel:`; the kind word is not part of the name.
  assert.match(blocks('A button says "F". When clicked, it hides the fruit list.\nFruit panel:\n    Text says "a".'), /when clicked, hide "fruit1"/);
});

test("a quoted name may be the header's words run together", () => {
  assert.match(blocks('A button says "Go". When clicked, open dialog "checkoutDialog".\nCheckout dialog, a dialog:\n    Text says "a".'), /open dialog "checkoutDialog1"/);
});

test("a list header holding other things: an error with a fix that keeps the names", () => {
  const [error] = proseErrors('Fruit list:\n    A card:\n        Text says "a".');
  assert.match(error.message, /Fruit list is a list, and a list holds items/);
  assert.equal(error.fixes[0].text, "Fruit panel");
});

test("a link that shows and hides: an error with a fix that makes it a button", () => {
  const [error] = proseErrors('A link says "How delivery works". When clicked, it shows and hides the delivery note.\nDelivery note:\n    Text says "a".');
  assert.match(error.message, /a link goes somewhere/);
  assert.equal(error.fixes[0].text, 'A button says "How delivery works"');
});

test("the pantry example builds, and its filter buttons are not disclosures", () => {
  const result = compileProject({ projectRoot: "examples/showcase/pantry" });
  assert.deepEqual(result.diagnostics.filter((d) => d.severity === "error"), []);
  const js = String(result.files.find((f) => f.path === "assets/kadam.home.js").contents);
  const controllers = /const controllers = (\[.*?\]);/.exec(js)[1];
  // "Fruit" (button3) shows one panel and hides the other: a choice, not a disclosure. The toggle is one.
  assert.doesNotMatch(controllers, /home-button3/);
  assert.match(controllers, /\["home-button8",\["home-delivery1"\],null\]/);
});

test("an email input, and it takes a phone number: the kind of answer a field takes", () => {
  assert.match(blocks('A form:\n    An email input labelled "Email".'), /it accepts email addresses/);
  assert.match(blocks('A form:\n    An input labelled "Phone". It takes a phone number.'), /it accepts phone numbers/);
  assert.match(blocks('A form:\n    An input labelled "Site". It takes a web address.'), /it accepts web addresses/);
});

test("a fix applied without asking is a slip of a letter, never another word", () => {
  const [slip] = proseErrors('A big blck button says "Send".');
  assert.equal(slip.fixes[0].text, "black");
  const [word] = proseErrors('A form:\n    An emial input labelled "Email".');
  assert.equal(word.fixes?.[0]?.text, "email");
  const [other] = proseErrors('A dark input labelled "Email".');
  assert.ok(other === undefined || other.fixes === undefined || other.fixes.every((fix) => fix.text !== "small"));
});

// From the GPT-5 first-try run (bench/FIRST-TRY.md).
test("a header can say its name: A dialog called checkoutDialog:", () => {
  const text = blocks('A button says "Go". When clicked, open dialog "checkoutDialog".\nA dialog called checkoutDialog:\n    A heading says "Checkout".');
  assert.match(text, /\n {4}checkoutDialog \{\n {8}a dialog/);
  assert.match(text, /open dialog "checkoutDialog"/);
  assert.match(blocks('Cart panel, called cart:\n    Text says "a".'), /\n {4}cart \{/);
});

test("a sentence naming a box, with lines under it, reads as a header; one with quoted words stays an error", () => {
  const text = blocks('A form.\n    A text field.\n        The label says "Name".');
  assert.match(text, /a form[\s\S]*a text field\n {12}the label says "Name"/);
  assert.equal(proseErrors('A form.\n    A text field.\n        The label says "Name".').length, 0);
  assert.match(proseErrors('A button says "Send".\n    A card:\n        Text says "x".')[0].message, /does not end with a colon/);
});

test("the page title is ..., and a remembered value by its owner's header words", () => {
  assert.match(blocks('The page title is "Contact".\nText says "a".'), /^page "Contact" \{/m);
  const text = blocks('Cart panel:\n    It remembers count, a number that starts as 0.\nText says "0". The text shows count of the cart panel.\nA button says "Add". When clicked, add 1 to count of the cart panel.');
  assert.match(text, /the text shows count of cart1/);
  assert.match(text, /when clicked, add 1 to count of cart1/);
  assert.match(proseErrors('The page remembers count, a number that starts as 0.')[0].message, /belongs to a thing on the page/);
});

test("a dialog that starts hidden still shows when it opens", async () => {
  const { compileText } = await import("../dist/compiler/compile.js");
  const result = compileText("home.kdm", 'kadam 0.4\n\nA button says "Go". When clicked, open dialog "checkoutDialog".\nA dialog called checkoutDialog:\n    It starts hidden.\n    A heading says "Checkout".\n');
  assert.deepEqual(result.diagnostics.filter((d) => d.severity === "error"), []);
  const html = String(result.files.find((f) => f.path === "index.html").contents);
  assert.doesNotMatch(/<dialog[^>]*>/.exec(html)[0], /data-kdm-hidden/);
});

test("lines indented under a button describe it; a thing indented under a button is still an error", () => {
  const text = blocks('A form:\n    It sends to "https://example.com/x".\n    A button says "Send".\n        It submits the form.');
  assert.match(text, /a button\n {12}the text says "Send"\n {12}it submits the form/);
  assert.equal(proseErrors('A form:\n    It sends to "https://example.com/x".\n    A button says "Send".\n        It submits the form.').length, 0);
  assert.match(proseErrors('A button says "Go".\n    A card:\n        Text says "x".')[0].message, /does not end with a colon/);
});
