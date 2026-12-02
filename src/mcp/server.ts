// D-53: `kadam mcp` — Kadam's agent tools as an MCP server over stdio.
//
// JSON-RPC 2.0, one message per line, written here with Node's own modules so
// Kadam keeps no runtime dependencies. Tool descriptions are short on
// purpose: a client sends them with every request.
//
//   claude mcp add kadam -- npx kadam mcp
//
// The browser stays open between calls, and the site is built again only when
// its files change, so each drive step costs a few tokens and no relaunch.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { compileText, type OutputFile } from "../compiler/compile.js";
import type { PageIR } from "../compiler/ir.js";
import { outlinePages } from "../compiler/outline.js";
import { compileProject } from "../compiler/project.js";
import type { Diagnostic } from "../core/diagnostics/diagnostic.js";
import { AGENT_TOPICS, agentReference, agentTopic } from "../cli/agent-reference.js";
import { findChrome } from "../drive/chrome.js";
import { DriveSession } from "../drive/session.js";
import { FAILED, readCannedApi, readChecks, runChecks } from "../drive/checks.js";
import { KADAM_VERSION } from "../version.js";

const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAIN = fileURLToPath(new URL("../cli/main.js", import.meta.url));

const path = { type: "string", description: "Project folder or .kdm file; default: the server's folder" };
const TOOLS = [
  {
    name: "kadam_reference",
    description: "How to write Kadam. No topic: the core (read first). Topics list every sentence of one area.",
    inputSchema: { type: "object", properties: { topic: { type: "string", enum: AGENT_TOPICS } } },
  },
  {
    name: "kadam_check",
    description: "Build in memory; errors and warnings with suggested fixes, one line each.",
    inputSchema: { type: "object", properties: { path } },
  },
  {
    name: "kadam_fix",
    description: "Apply fix 1 of every fixable problem, writing the files; says what changed.",
    inputSchema: { type: "object", properties: { path } },
  },
  {
    name: "kadam_outline",
    description: "Each page's element handles, kinds, words and actions. Handles are what kadam_drive uses.",
    inputSchema: { type: "object", properties: { path, page: { type: "string", description: "Route, e.g. /pricing" } } },
  },
  {
    name: "kadam_drive",
    description: "Use the built site in a hidden browser by handle. Steps, one per line or ;-separated: open /route, click x, hover x, type x \"words\", press Escape|Enter|Tab, width 390, back, check, outline. Says what changed, whether it matches the source, and problems. Rebuilds when files change.",
    inputSchema: { type: "object", properties: { path, steps: { type: "string" } }, required: ["steps"] },
  },
  {
    name: "kadam_test",
    description: "Run the saved checks (checks/*.check: drive steps and expect lines). One line when all pass; else each failure.",
    inputSchema: { type: "object", properties: { path } },
  },
  {
    name: "kadam_look",
    description: "A small picture of one element, only when words are not enough.",
    inputSchema: { type: "object", properties: { path, handle: { type: "string" } }, required: ["handle"] },
  },
];

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };

interface Build {
  readonly ok: boolean;
  readonly diagnostics: readonly Diagnostic[];
  readonly pages: readonly PageIR[];
  readonly files: readonly OutputFile[];
  readonly root: string;
}

function build(target: string): Build {
  if (statSync(target).isDirectory()) {
    const result = compileProject({ projectRoot: target });
    return { ok: result.ok, diagnostics: result.diagnostics, pages: result.pages, files: result.files, root: target };
  }
  const result = compileText(target, readFileSync(target, "utf8"));
  return { ok: result.ok, diagnostics: result.diagnostics, pages: result.page === null ? [] : [result.page], files: result.files, root: "" };
}

/** One line per problem, then its hint and fixes, indented. */
function describe(diagnostics: readonly Diagnostic[], root: string): string {
  if (diagnostics.length === 0) return "ok: it builds with no errors or warnings";
  const lines: string[] = [];
  for (const diagnostic of diagnostics.slice(0, 40)) {
    const file = root === "" || !isAbsolute(diagnostic.span.file) ? diagnostic.span.file : relative(root, diagnostic.span.file);
    lines.push(`${diagnostic.severity} ${diagnostic.code} ${file}:${diagnostic.span.start.line}:${diagnostic.span.start.column}: ${diagnostic.message}`);
    if (diagnostic.hint !== undefined) lines.push(`  ${diagnostic.hint}`);
    (diagnostic.fixes ?? []).forEach((fix, index) => lines.push(`  fix ${index + 1}: ${fix.label}`));
  }
  if (diagnostics.length > 40) lines.push(`... and ${diagnostics.length - 40} more`);
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
  lines.push(errors === 0 ? "ok: it builds (warnings only)" : `${errors} ${errors === 1 ? "error" : "errors"}; nothing is built until they are fixed (kadam_fix applies fix 1 of each)`);
  return lines.join("\n");
}

export class KadamMcpServer {
  readonly #root: string;
  #session: DriveSession | null = null;
  #sessionTarget = "";
  #fingerprint = "";

  constructor(root: string) {
    this.#root = root;
  }

  #target(given: unknown): string {
    const target = typeof given === "string" && given !== "" ? resolve(this.#root, given) : this.#root;
    if (!existsSync(target)) throw new Error(`${target} does not exist`);
    return target;
  }

  async call(name: string, args: Record<string, unknown>): Promise<{ content: Content[]; isError?: boolean }> {
    const text = (value: string, isError = false): { content: Content[]; isError?: boolean } => ({ content: [{ type: "text", text: value }], ...(isError ? { isError: true } : {}) });
    switch (name) {
      case "kadam_reference": {
        if (args.topic === undefined) return text(agentReference());
        const topic = agentTopic(String(args.topic));
        return topic === null ? text(`no topic ${JSON.stringify(args.topic)}; topics: ${AGENT_TOPICS.join(", ")}`, true) : text(topic);
      }
      case "kadam_check": {
        const result = build(this.#target(args.path));
        return text(describe(result.diagnostics, result.root), !result.ok);
      }
      case "kadam_fix": {
        const run = spawnSync(process.execPath, [MAIN, "fix", this.#target(args.path), "--first"], { encoding: "utf8" });
        return text(`${run.stdout}${run.stderr}`.trim(), run.status !== 0);
      }
      case "kadam_outline": {
        const result = build(this.#target(args.path));
        if (!result.ok) return text(describe(result.diagnostics, result.root), true);
        const page = typeof args.page === "string" ? args.page : null;
        const pages = page === null ? result.pages : result.pages.filter((candidate) => candidate.route === page || candidate.route === `${page}/` || candidate.title === page);
        if (pages.length === 0) return text(`no page ${JSON.stringify(page)}; pages: ${result.pages.map((candidate) => candidate.route).join(", ")}`, true);
        return text(outlinePages(pages).trimEnd());
      }
      case "kadam_test": {
        const target = this.#target(args.path);
        const prepared = await this.#prepare(target);
        if (typeof prepared === "string") return text(prepared, true);
        const run = await runChecks(prepared.session, readChecks(target), prepared.home);
        return text(run.lines.join("\n"), run.failed);
      }
      case "kadam_drive":
      case "kadam_look": {
        const target = this.#target(args.path);
        const prepared = await this.#prepare(target);
        if (typeof prepared === "string") return text(prepared, true);
        const session = prepared.session;
        if (name === "kadam_look") {
          if (session.route === null) await session.run(`open ${prepared.home}`);
          const picture = await session.picture(String(args.handle ?? ""));
          if (typeof picture === "string") return text(picture, true);
          return { content: [{ type: "image", data: picture.data, mimeType: "image/png" }, { type: "text", text: `${args.handle}, ${picture.width} by ${picture.height}px` }] };
        }
        const steps = String(args.steps ?? "").split(/;|\n/).map((step) => step.trim()).filter((step) => step !== "");
        if (session.route === null && !/^open\b/.test(steps[0] ?? "")) steps.unshift(`open ${prepared.home}`);
        const lines = [...prepared.notes];
        let failed = false;
        for (const step of steps) {
          lines.push(`> ${step}`);
          for (const line of await session.run(step)) {
            lines.push(`  ${line}`);
            if (FAILED.test(line)) failed = true;
          }
        }
        return text(lines.join("\n"), failed);
      }
      default:
        return text(`no tool ${name}`, true);
    }
  }

  /** The open browser for this site, rebuilt when its files change. */
  async #prepare(target: string): Promise<{ session: DriveSession; home: string; notes: string[] } | string> {
    const result = build(target);
    if (!result.ok) return describe(result.diagnostics, result.root);
    const fingerprint = createHash("sha256").update(result.files.map((file) => `${file.path}\0${typeof file.contents === "string" ? file.contents : Buffer.from(file.contents).toString("base64")}`).join("\0")).digest("hex");
    const home = result.pages.some((page) => page.route === "/") ? "/" : result.pages[0]?.route ?? "/";
    const notes: string[] = [];
    if (this.#session === null || this.#sessionTarget !== target) {
      this.#session?.close();
      const chrome = findChrome();
      if (chrome === null) return "no Chrome, Chromium, Edge or Brave found; install one or set KADAM_CHROME to its path";
      this.#session = new DriveSession(result.pages, result.files, tmpdir());
      await this.#session.start(chrome);
      this.#session.answers(readCannedApi(target));
      this.#sessionTarget = target;
      this.#fingerprint = fingerprint;
    } else if (fingerprint !== this.#fingerprint) {
      notes.push(...(await this.#session.update(result.pages, result.files)));
      this.#fingerprint = fingerprint;
    }
    return { session: this.#session, home, notes };
  }

  close(): void {
    this.#session?.close();
    this.#session = null;
  }

  /** One JSON-RPC message in; the reply to write, or null for a notification. */
  async handle(message: { jsonrpc?: string; id?: number | string | null; method?: string; params?: Record<string, unknown> }): Promise<Record<string, unknown> | null> {
    const reply = (result: unknown): Record<string, unknown> => ({ jsonrpc: "2.0", id: message.id ?? null, result });
    const failure = (code: number, text: string): Record<string, unknown> => ({ jsonrpc: "2.0", id: message.id ?? null, error: { code, message: text } });
    const isNotification = message.id === undefined || message.id === null;
    switch (message.method) {
      case "initialize": {
        const asked = String(message.params?.protocolVersion ?? "");
        return reply({
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "kadam", version: KADAM_VERSION },
          instructions: "Kadam builds websites from precise English. Read kadam_reference first. Check with kadam_check, then use kadam_outline and kadam_drive instead of screenshots.",
        });
      }
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools: TOOLS });
      case "tools/call": {
        const name = String(message.params?.name ?? "");
        const args = (message.params?.arguments ?? {}) as Record<string, unknown>;
        try {
          return reply(await this.call(name, args));
        } catch (error) {
          return reply({ content: [{ type: "text", text: `failed: ${error instanceof Error ? error.message : String(error)}` }], isError: true });
        }
      }
      default:
        return isNotification ? null : failure(-32601, `method not found: ${message.method ?? ""}`);
    }
  }
}

/** Serve over stdin and stdout until stdin closes. */
export async function serveMcp(root: string): Promise<void> {
  const server = new KadamMcpServer(root);
  const lines = createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY });
  let queue = Promise.resolve();
  lines.on("line", (line) => {
    if (line.trim() === "") return;
    // Calls run one at a time, in order: drive steps share one browser.
    queue = queue.then(async () => {
      let message: Parameters<KadamMcpServer["handle"]>[0];
      try {
        message = JSON.parse(line);
      } catch {
        process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } })}\n`);
        return;
      }
      const answer = await server.handle(message);
      if (answer !== null) process.stdout.write(`${JSON.stringify(answer)}\n`);
    });
  });
  await new Promise<void>((done) => lines.on("close", () => done()));
  await queue;
  server.close();
}
