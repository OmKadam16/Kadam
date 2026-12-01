import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { findChrome } from "../dist/drive/chrome.js";

// D-53: `kadam mcp`, spoken to as an MCP client would.

const root = fileURLToPath(new URL("..", import.meta.url));

/** Starts `kadam mcp` in `dir`; `send` returns the reply to one request. */
function client(dir) {
  const child = spawn(process.execPath, [join(root, "dist/cli/main.js"), "mcp", dir], { stdio: ["pipe", "pipe", "inherit"] });
  const waiting = new Map();
  createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  let next = 0;
  const send = (method, params) => new Promise((resolve) => {
    const id = ++next;
    waiting.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
  const notify = (method) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method })}\n`);
  const call = async (name, args = {}) => (await send("tools/call", { name, arguments: args })).result;
  setTimeout(() => child.kill(), 110000).unref();
  const close = () => new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.on("exit", resolve);
    child.stdin.end();
  });
  return { send, notify, call, close };
}

test("the handshake, the tools, and short descriptions", async (t) => {
  const mcp = client(join(root, "examples/reference/dashboard"));
  t.after(() => mcp.close());
  const init = await mcp.send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal(init.result.serverInfo.name, "kadam");
  assert.deepEqual(init.result.capabilities, { tools: { listChanged: false } });
  mcp.notify("notifications/initialized");
  const { tools } = (await mcp.send("tools/list", {})).result;
  assert.deepEqual(tools.map((tool) => tool.name), ["kadam_reference", "kadam_check", "kadam_fix", "kadam_outline", "kadam_drive", "kadam_test", "kadam_look"]);
  // A client sends every tool definition with every request: keep them small.
  assert.ok(JSON.stringify(tools).length < 2600, `tool definitions are ${JSON.stringify(tools).length} characters`);
  const unknown = await mcp.send("resources/list", {});
  assert.equal(unknown.error.code, -32601);
  await mcp.close();
});

test("reference, check, outline and fix", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kadam-mcp-"));
  cpSync(join(root, "examples/showcase/fernwood"), dir, { recursive: true, filter: (path) => !path.includes("/dist") && !path.includes("/screenshots") });
  const mcp = client(dir);
  t.after(() => mcp.close());
  await mcp.send("initialize", { protocolVersion: "2025-03-26", capabilities: {} });
  assert.match((await mcp.call("kadam_reference")).content[0].text, /^# Kadam for coding agents/);
  assert.match((await mcp.call("kadam_reference", { topic: "motion" })).content[0].text, /It appears word by word\./);
  assert.equal((await mcp.call("kadam_check")).content[0].text, "ok: it builds with no errors or warnings");
  assert.match((await mcp.call("kadam_outline")).content[0].text, /heading1 h1 "Slow journeys to the edges of the map"/);
  const home = join(dir, "pages/home.kdm");
  writeFileSync(home, readFileSync(home, "utf8").replace('A NavLink says "About".', 'A NavLnk says "About".'));
  const broken = await mcp.call("kadam_check");
  assert.equal(broken.isError, true);
  assert.match(broken.content[0].text, /^error KDM\d{4} pages\/home\.kdm:\d+:\d+: /m);
  assert.match(broken.content[0].text, /I don't know "NavLnk"[\s\S]*fix 1: A NavLink says "About"/);
  const fixed = await mcp.call("kadam_fix");
  assert.match(fixed.content[0].text, /everything is fixed/);
  assert.match(readFileSync(home, "utf8"), /A NavLink says "About"\./);
  await mcp.close();
});

test("drive keeps one browser, rebuilds when files change, and look returns a picture", { skip: findChrome() === null ? "no Chrome on this machine" : false, timeout: 120000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kadam-mcp-drive-"));
  cpSync(join(root, "examples/reference/dashboard"), dir, { recursive: true, filter: (path) => !path.includes("/dist") });
  const mcp = client(dir);
  t.after(() => mcp.close());
  await mcp.send("initialize", { protocolVersion: "2025-06-18", capabilities: {} });
  const first = await mcp.call("kadam_drive", { steps: "click inviteButton; press Escape" });
  assert.match(first.content[0].text, /> open \/\n  opened \/ "Overview"\n> click inviteButton\n  dialog inviteDialog opened/);
  assert.notEqual(first.isError, true);
  // The same browser, still on /, in a second call.
  const second = await mcp.call("kadam_drive", { steps: "check" });
  assert.equal(second.content[0].text, "> check\n  no problems on / at 1280px");
  const page = join(dir, "pages/overview.kdm");
  writeFileSync(page, readFileSync(page, "utf8").replace('the text says "This week"', 'the text says "This month"'));
  const third = await mcp.call("kadam_drive", { steps: "outline" });
  assert.match(third.content[0].text, /^the source changed; \/ was loaded again\n/);
  assert.match(third.content[0].text, /pageTitle h1 "This month"/);
  const look = await mcp.call("kadam_look", { handle: "pageTitle" });
  assert.equal(look.content[0].type, "image");
  assert.equal(look.content[0].mimeType, "image/png");
  assert.ok(Buffer.from(look.content[0].data, "base64").subarray(1, 4).toString() === "PNG");
  // D-54: saved checks run in the same browser.
  mkdirSync(join(dir, "checks"), { recursive: true });
  writeFileSync(join(dir, "checks/invite.check"), "click inviteButton\nexpect inviteDialog open\nexpect pageTitle says \"This month\"\n");
  const tested = await mcp.call("kadam_test", {});
  assert.equal(tested.content[0].text, "kadam test: 1 check, 2 expectations, all passed");
  const missing = await mcp.call("kadam_drive", { steps: "click nowhere" });
  assert.equal(missing.isError, true);
  await mcp.close();
});
