import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { compileText } from "../dist/compiler/compile.js";
import { compileProject } from "../dist/compiler/project.js";
import { routeMatches, routePatternFile } from "../dist/compiler/routes.js";

// D-58 part A: app logic.

const page = (text) => compileText("home.kdm", `kadam 0.4\n\n${text}\n`);
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const js = (result) => String(result.files.find((f) => f.path.endsWith(".js"))?.contents ?? "");
const html = (result) => String(result.files.find((f) => f.path === "index.html")?.contents ?? "");
function site(files) {
  const root = mkdtempSync(join(tmpdir(), "kadam-logic-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return compileProject({ projectRoot: root });
}
const fileJs = (result, path) => String(result.files.find((f) => f.path === path)?.contents ?? "");

test("A2: Only when ...: and Otherwise:", () => {
  const result = page('Account panel:\n    It remembers signedIn, a boolean that starts as false.\n    Only when signedIn is true:\n        Text says "Welcome back".\n    Otherwise:\n        A button says "Sign in". When clicked, set signedIn to true.');
  assert.deepEqual(errors(result), []);
  assert.match(html(result), /data-kdm-id="home-box1" data-kdm-hidden>/);
  assert.match(html(result), /data-kdm-id="home-box2">/);
  assert.match(js(result), /const hiddenWhen = \[\["home-box2","home-account1\.signedIn",true,"data-kdm-hidden"\]\];/);
  assert.match(errors(page('A box:\n    Otherwise:\n        Text says "x".'))[0], /Otherwise: follows an Only when/);
});

test("A3: a checkbox keeps a boolean, a slider a number", () => {
  const result = page('Settings:\n    It remembers dark, a boolean that starts as false.\n    It remembers size, a number that starts as 16.\n    A checkbox labelled "Dark mode". Its value goes into dark.\n    A slider labelled "Size". It goes from 10 to 30. Its value goes into size.');
  assert.deepEqual(errors(result), []);
  assert.match(js(result), /if \(control\.type === "checkbox"\) state\.set\(key, control\.checked\);/);
  assert.match(errors(page('Settings:\n    It remembers size, a number that starts as 1.\n    A checkbox labelled "X". Its value goes into size.'))[0], /needs a boolean state, but size is a number/);
});

test("A1: worked-out values in text", () => {
  const result = site({ "pages/home.kdm": 'kadam 0.4\n\nCart panel:\n    It remembers todos, a list where each todo has a title as text and a cost as a number.\n    It remembers count, a number that starts as 2.\n    It remembers price, a number that starts as 3.\n    Text says "{number of todos} to do, {sum of cost in todos} in all".\n    Text says "Total: {count times price}".\n    For each todo in todos:\n        Text says "{title}".\n' });
  assert.deepEqual(errors(result), []);
  const out = fileJs(result, "assets/kadam.home.js");
  assert.match(out, /\[\["count","todos"\]," to do, ",\["sum","cost","todos"\]," in all"\]/);
  assert.match(out, /\["calc","times",\["home-cart1\.count"\],\["home-cart1\.price"\]\]/);
  assert.match(String(result.files.find((f) => f.path === "index.html").contents), />Total: 6</);
  assert.match(errors(page('A box:\n    It remembers count, a number that starts as 1.\n    Text says "{number of todos}".'))[0], /nothing on this page remembers or loads a list called todos/);
});

test("A4: a row's record changes, checked against its fields", () => {
  const todo = (effect) => site({ "pages/home.kdm": `kadam 0.4\n\nTodo panel:\n    It remembers todos, a list where each todo has a title as text and a done as yes/no.\n    For each todo in todos:\n        Text says "{title}".\n        A button says "Done". When clicked, ${effect}.\n` });
  const result = todo("flip the done of this todo");
  assert.deepEqual(errors(result), []);
  assert.match(fileJs(result, "assets/kadam.home.js"), /\["item-set","done",1,null\]/);
  assert.match(errors(todo("flip the title of this todo"))[0], /flip changes a yes\/no field/);
  assert.match(errors(todo("set the size of this todo to 1"))[0], /each todo has no size/);
});

test("A5: timers, repeating ones paused while the tab is hidden", () => {
  const result = page('Clock panel:\n    It remembers ticks, a number that starts as 0.\n    Every second, add 1 to ticks.\n    Text says "{ticks} seconds".\n    Banner:\n        Text says "Hi".\n        After 2 seconds, it is hidden.');
  assert.deepEqual(errors(result), []);
  assert.match(js(result), /for \(const \[ms, again, effects\] of \[\[1000,1,\[\["add","home-clock1\.ticks",1\]\]\],\[2000,0,/);
  assert.match(js(result), /if \(!document\.hidden\) run\(effects\)/);
  assert.match(errors(page('A box:\n    Every 0.5 seconds, it is hidden.'))[0], /at most once a second/);
});

test("A6: values in a load's address, loaded again when they change", () => {
  const result = site({ "pages/home.kdm": 'kadam 0.4\n\nShop:\n    It remembers query, a text that starts as "".\n    A search box labelled "Search". Its words go into query.\n    Products:\n        It loads products from "/api/products?search={query}".\n        Each product has a name as text.\n        While loading, it shows the loading note.\n        When there are none, it shows the empty note.\n        When loading fails, it shows the error note.\n        Loading note:\n            Text says "L".\n        Empty note:\n            Text says "E".\n        Error note:\n            Text says "F".\n        For each product in products:\n            Text says "{name}".\n' });
  assert.deepEqual(errors(result), []);
  const out = fileJs(result, "assets/kadam.home.js");
  assert.match(out, /"\/api\/products\?search=\{query\}"/);
  assert.match(out, /\[\["query","home-shop1\.query"\]\]\]\];/);
  assert.match(out, /function followAddresses\(\)/);
});

test("A7: a page for one record, written once and found for any id", () => {
  const product = 'kadam 0.4\n\nProduct panel:\n    It loads product from "/api/products/{id}".\n    Each product has a name as text.\n    While loading, it shows the loading note.\n    When there are none, it shows the empty note.\n    When loading fails, it shows the error note.\n    Loading note:\n        Text says "L".\n    Empty note:\n        Text says "E".\n    Error note:\n        Text says "F".\n    For each product in product:\n        A big heading says "{name}".\n';
  const result = site({ "pages/home.kdm": 'kadam 0.4\n\nA link says "Pears". It goes to "/products/7".\n', "pages/products/[id].kdm": product });
  assert.deepEqual(errors(result), []);
  assert.ok(result.files.some((f) => f.path === "products/_id/index.html"));
  assert.match(String(result.files.find((f) => f.path === "index.html").contents), /href="\/products\/7"/);
  assert.match(fileJs(result, "assets/kadam.products-_id.js"), /\[\[":id","route:1"\]\]/);
  assert.equal(routePatternFile(["index.html", "products/_id/index.html"], "/products/7"), "products/_id/index.html");
  assert.equal(routePatternFile(["products/_id/index.html"], "/products/7/reviews"), null);
  assert.ok(routeMatches("/products/:id/", "/products/7"));
});
