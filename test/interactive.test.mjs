import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compileText } from "../dist/compiler/compile.js";
import { compileProject } from "../dist/compiler/project.js";
import { pageTemplate, TEMPLATE_ENGINES } from "../dist/compiler/server-templates.js";

// D-56 parts 2 and 3: interactive pages, and templates for server-rendered backends.

const page = (text) => compileText("home.kdm", `kadam 0.4\n\n${text}\n`);
/** A one-page project: `For each` lists need one. */
function site(text) {
  const root = mkdtempSync(join(tmpdir(), "kadam-interactive-"));
  mkdirSync(join(root, "pages"));
  writeFileSync(join(root, "pages/home.kdm"), `kadam 0.4\n\n${text}\n`);
  return compileProject({ projectRoot: root });
}
const homeJs = (result) => String(result.files.find((f) => f.path === "assets/kadam.home.js")?.contents ?? "");
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const js = (result) => String(result.files.find((f) => f.path.endsWith(".js"))?.contents ?? "");
const html = (result) => String(result.files.find((f) => f.path === "index.html").contents);

test("text with live values starts with them and follows them", () => {
  const result = page('Cart panel:\n    It remembers count, a number that starts as 0.\n    Text says "{count} items in your cart".\n    A button says "Add". When clicked, add 1 to count.');
  assert.deepEqual(errors(result), []);
  assert.match(html(result), /aria-live="polite">0 items in your cart<\/p>/);
  assert.match(js(result), /const templates = \[\["home-text1",\[\["home-cart1\.count"\]," items in your cart"\]\]\];/);
  // Braces that name nothing remembered stay words.
  assert.match(html(page('Text says "{nothing} here".')), />\{nothing\} here</);
});

test("remembered across visits, with the paragraph forms people write", () => {
  const result = page('Settings:\n    It remembers theme, text that starts as "light", across visits.\n    A button says "Dark". When clicked, set theme to "dark".');
  assert.deepEqual(errors(result), []);
  assert.match(js(result), /const persisted = \["home-settings1\.theme"\];/);
  assert.match(js(result), /localStorage\.setItem\(`kadam:\$\{key\}`/);
});

test("show the message: one status area for the page", () => {
  const result = page('A button says "Save". When clicked, show the message "Saved".');
  assert.deepEqual(errors(result), []);
  assert.match(js(result), /messageArea\.setAttribute\("role", "status"\)/);
  assert.match(js(result), /\["message","Saved"\]/);
  const css = String(result.files.find((f) => f.path === "assets/kadam.home.css").contents);
  assert.match(css, /\.kdm-message \{\n  position: fixed;/);
});

test("search: a field's words go into a state, and a list keeps the records that contain them", () => {
  const result = site([
    "Shop section:",
    '    It remembers query, a text that starts as "".',
    '    A search input labelled "Search". Its words go into query.',
    "    Products:",
    '        It loads products from "/api/products".',
    "        Each product has a name as text.",
    "        While loading, it shows the loading note.",
    "        When there are none, it shows the empty note.",
    "        When loading fails, it shows the error note.",
    "        Loading note:", '            Text says "Loading".',
    "        Empty note:", '            Text says "None".',
    "        Error note:", '            Text says "Failed".',
    "        For each product in products:",
    "            Only where the name of product contains query.",
    '            Text says "{name}".',
  ].join("\n"));
  assert.deepEqual(errors(result), []);
  assert.match(html(result), /type="search"/);
  assert.match(homeJs(result), /\["name",false,"","home-shop1\.query",null,"contains"\]/);
  assert.match(homeJs(result), /control\.addEventListener\("input"/);
  assert.match(errors(page('A box:\n    It remembers count, a number that starts as 0.\n    An input labelled "X". Its words go into count.'))[0], /needs a text state, but count is a number/);
});

test("lists people change: add, remove this one, clear; checked where they are used", () => {
  const todos = [
    "Todo panel:",
    "    It remembers todos, a list where each todo has a title as text, kept across visits.",
    "    When there are none, it shows the empty note.",
    '    An input labelled "New todo".',
    '    A button says "Add". When clicked, add the words of the new todo field to todos.',
    "    Empty note:", '        Text says "Nothing to do".',
    "    For each todo in todos:",
    '        Text says "{title}".',
    '        A button says "Remove". When clicked, remove this todo.',
    '    A button says "Clear all". When clicked, clear todos.',
  ].join("\n");
  const result = site(todos);
  assert.deepEqual(errors(result), []);
  const out = homeJs(result);
  assert.match(out, /\["list-add","todos","title","home-field1"\]/);
  assert.match(out, /const itemHandlers = new Map\(\[\["home-todo2-button2",\[\["list-remove","todos"\]\]\]\]\);/);
  assert.match(out, /const persistedLists = \["todos"\];/);
  assert.match(out, /function run\(effects, item = null\)/);
  assert.match(errors(page('A button says "X". When clicked, remove this todo.'))[0], /goes inside the list/);
  assert.match(errors(page('A box:\n    A button says "X". When clicked, clear todos.'))[0], /nothing on this page remembers a list called todos/);
});

test("forms send to a path on the site, which goes to its own backend", () => {
  const result = page('A form:\n    It sends to "/contact".\n    An input labelled "Name".\n    A button says "Send". It submits the form.');
  assert.deepEqual(errors(result), []);
  assert.match(html(result), /action="\/contact" method="post"/);
});

test("server templates: every engine turns a loaded list into its loop", () => {
  const root = mkdtempSync(join(tmpdir(), "kadam-templates-"));
  mkdirSync(join(root, "pages"));
  writeFileSync(join(root, "pages/home.kdm"), [
    "kadam 0.4", "", "Products:",
    '    It loads products from "/api/products".',
    "    Each product has a name as text.",
    "    While loading, it shows the loading note.",
    "    When there are none, it shows the empty note.",
    "    When loading fails, it shows the error note.",
    "    Loading note:", '        Text says "Loading".',
    "    Empty note:", '        Text says "No products yet".',
    "    Error note:", '        Text says "Failed".',
    "    For each product in products:", '        Text says "{name}".', "",
  ].join("\n"));
  const loops = {
    jinja: ["{% for product in products %}", "{{ product.name }}", "{% if not products %}"],
    erb: ["<% products.each do |product| %>", '<%= ERB::Util.h(product["name"]) %>', "<% if products.empty? %>"],
    blade: ["@foreach ($products as $product)", "{{ $product['name'] }}", "@if (empty($products))"],
    go: ["{{range .products}}", "{{.name}}", "{{if not .products}}"],
    ejs: ["<% products.forEach((product) => { %>", "<%= product.name %>", "<% if (products.length === 0) { %>"],
    handlebars: ["{{#each products}}", "{{this.name}}", "{{#unless products.length}}"],
  };
  for (const engine of TEMPLATE_ENGINES) {
    const result = compileProject({ projectRoot: root, templates: engine });
    assert.deepEqual(errors(result), [], engine);
    const template = result.files.find((f) => f.path.startsWith("templates/index"));
    assert.ok(template !== undefined, engine);
    const text = String(template.contents);
    for (const piece of loops[engine]) assert.ok(text.includes(piece), `${engine}: ${piece}`);
    assert.match(text, /data-kdm-served/);
    assert.doesNotMatch(text, /<template data-kdm-template/);
  }
  assert.equal(typeof pageTemplate, "function");
  // Ruby's own ERB fills the rows and escapes them.
  const ruby = spawnSync("ruby", ["-v"], { encoding: "utf8" });
  if (ruby.status === 0) {
    const erb = String(compileProject({ projectRoot: root, templates: "erb" }).files.find((f) => f.path === "templates/index.html.erb").contents);
    writeFileSync(join(root, "page.erb"), erb);
    const run = spawnSync("ruby", ["-rerb", "-e", 'products = [{"name" => "<b>Pears</b>"}]; print ERB.new(File.read(ARGV[0])).result(binding)', join(root, "page.erb")], { encoding: "utf8" });
    assert.match(run.stdout, /&lt;b&gt;Pears&lt;\/b&gt;/);
    assert.doesNotMatch(run.stdout, /No products yet/);
  }
});
