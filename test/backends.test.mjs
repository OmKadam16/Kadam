import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compileProject } from "../dist/compiler/project.js";
import { compileText } from "../dist/compiler/compile.js";

// D-56: talking to any backend.

const page = (text) => compileText("home.kdm", `kadam 0.4\n\n${text}\n`);
const errors = (result) => result.diagnostics.filter((d) => d.severity === "error").map((d) => d.message);
const js = (result) => String(result.files.find((f) => f.path.endsWith(".js"))?.contents ?? "");
const CART = 'Cart panel:\n    It remembers count, a number that starts as 0.\n    A button says "Order". When clicked, send count to "/api/orders". When it is sent, it shows the thanks note. When sending fails, it shows the sorry note.\n    Thanks note:\n        Text says "Thanks".\n    Sorry note:\n        Text says "Sorry".';

test("a button sends JSON, with the sent and failed notes, cookies and CSRF headers", () => {
  const result = page(CART);
  assert.deepEqual(errors(result), []);
  const out = js(result);
  assert.match(out, /\["send","POST","\/api\/orders",\[\["count","home-cart1\.count"\]\],"home-thanks1","home-sorry1"\]/);
  assert.match(out, /async function run\(effects\)/);
  assert.match(out, /headers\["x-csrftoken"\] = django/);
  assert.match(out, /headers\["x-xsrf-token"\] = xsrf/);
  assert.match(out, /cookie\("CSRF-TOKEN"\)/);
  assert.match(out, /credentials: credentialsFor\(url\)/);
  const html = String(result.files.find((f) => f.path === "index.html").contents);
  assert.match(html, /data-kdm-id="home-thanks1" data-kdm-hidden role="status"/);
  assert.match(html, /data-kdm-id="home-sorry1" data-kdm-hidden role="alert"/);
});

test("put, patch and delete; send an email stays an email link", () => {
  const blocks = (effect) => compileText("t.kdm", `kadam 0.3\n\npage "T" {\n    box {\n        a container\n        it remembers count, a number that starts as 0\n        orderButton {\n            a button\n            the text says "Go"\n            when clicked, ${effect}\n        }\n    }\n}\n`);
  assert.match(js(blocks('put count to "/api/cart"')), /\["send","PUT","\/api\/cart"/);
  assert.match(js(blocks('patch count to "/api/cart"')), /\["send","PATCH"/);
  assert.match(js(blocks('delete "/api/cart/7"')), /\["send","DELETE","\/api\/cart\/7",\[\]/);
  assert.deepEqual(errors(blocks('send an email to "hello@acme.com"')), []);
  assert.match(errors(blocks('send count to "http://example.com/x"'))[0], /must use https/);
});

test("pages that do not send keep their runtime as it was", () => {
  const out = js(page('Menu:\n    It remembers open, a boolean that starts as false.\n    A button says "Menu". When clicked, flip open.'));
  assert.doesNotMatch(out, /async function run|csrfHeaders/);
});

test("kadam.json api: a backend address, where to sign in, and its checks", () => {
  const root = mkdtempSync(join(tmpdir(), "kadam-api-"));
  cpSync("test/fixtures/backend-site", root, { recursive: true });
  writeFileSync(join(root, "kadam.json"), JSON.stringify({ kadam: "0.3", name: "x", api: { url: "https://api.example.com", signIn: "/login/" } }));
  const result = compileProject({ projectRoot: root });
  assert.deepEqual(errors(result), []);
  const out = String(result.files.find((f) => f.path === "assets/kadam.home.js").contents);
  assert.match(out, /const API = "https:\/\/api\.example\.com";/);
  assert.match(out, /const SIGN_IN = "\/login\/";/);
  assert.match(out, /"https:\/\/api\.example\.com\/api\/orders"/);
  assert.match(out, /"https:\/\/api\.example\.com\/api\/products"/);
  writeFileSync(join(root, "kadam.json"), JSON.stringify({ kadam: "0.3", name: "x", api: { url: "http://api.example.com", signIn: "login" } }));
  const bad = errors(compileProject({ projectRoot: root }));
  assert.ok(bad.some((m) => /must be an https address/.test(m)));
  assert.ok(bad.some((m) => /signIn must be a path/.test(m)));
});

test("OpenAPI: the pages agree with the backend, and a renamed field is an error", () => {
  assert.deepEqual(errors(compileProject({ projectRoot: "test/fixtures/backend-site" })), []);
  const root = mkdtempSync(join(tmpdir(), "kadam-openapi-"));
  cpSync("test/fixtures/backend-site", root, { recursive: true });
  const schema = readFileSync(join(root, "openapi.json"), "utf8")
    .replace('"name": { "type": "string" }', '"title": { "type": "string" }')
    .replace('"count": { "type": "integer" }', '"count": { "type": "string" }');
  writeFileSync(join(root, "openapi.json"), schema);
  const said = errors(compileProject({ projectRoot: root }));
  assert.ok(said.includes("/api/products records have no name"), said.join("\n"));
  assert.ok(said.some((m) => /count is text in openapi\.json, but the page remembers it as number/.test(m)), said.join("\n"));
  writeFileSync(join(root, "openapi.json"), "{}");
  assert.ok(errors(compileProject({ projectRoot: root })).some((m) => /not an OpenAPI 3 file/.test(m)));
});
