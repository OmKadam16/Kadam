import { existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

import { compileProject } from "../compiler/project.js";
import { findChrome } from "../drive/chrome.js";
import { readCannedApi, readChecks, runChecks } from "../drive/checks.js";
import { DriveSession } from "../drive/session.js";

/**
 * D-54: `kadam test [project] [--width 390]` runs the project's saved checks
 * (`checks/*.check`, drive steps one per line) in one hidden browser and says
 * one line when they all pass.
 */
export async function runTestCommand(args: readonly string[]): Promise<number> {
  const at = args.indexOf("--width");
  const width = at === -1 ? 1280 : Number(args[at + 1]);
  if (!Number.isFinite(width) || width < 200) {
    console.error("kadam test: --width needs a number of pixels, for example --width 390");
    return 2;
  }
  const root = resolve(args.find((arg, index) => !arg.startsWith("-") && args[index - 1] !== "--width") ?? ".");
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    console.error(`kadam test: ${root} is not a project folder`);
    return 2;
  }
  const result = compileProject({ projectRoot: root });
  const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (errors.length > 0) {
    for (const error of errors.slice(0, 10)) console.log(`error ${error.code} ${error.span.file}:${error.span.start.line}: ${error.message}${error.hint === undefined ? "" : ` (${error.hint})`}`);
    console.log("fix these first: kadam fix --first applies the suggested fixes");
    return 1;
  }
  const checks = readChecks(root);
  if (checks.length === 0) {
    console.log("kadam test: no saved checks; add checks/<name>.check with drive steps, one per line");
    return 1;
  }
  const chrome = findChrome();
  if (chrome === null) {
    console.error("kadam test: no Chrome, Chromium, Edge or Brave found; install one or set KADAM_CHROME to its path");
    return 2;
  }
  const session = new DriveSession(result.pages, result.files, tmpdir());
  try {
    await session.start(chrome);
    session.answers(readCannedApi(root));
    const home = result.pages.some((page) => page.route === "/") ? "/" : result.pages[0]?.route ?? "/";
    const run = await runChecks(session, checks, home, width);
    for (const line of run.lines) console.log(line);
    return run.failed ? 1 : 0;
  } finally {
    session.close();
  }
}
