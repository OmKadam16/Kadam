import { existsSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

import { compileText } from "../compiler/compile.js";
import { compileProject } from "../compiler/project.js";
import { findChrome } from "../drive/chrome.js";
import { DriveSession } from "../drive/session.js";
import { FAILED, readCannedApi } from "../drive/checks.js";

/**
 * D-53: `kadam drive [path] [--width 390] [--do "open /; click download; check"]`
 * builds the site in memory, opens it in a hidden Chrome and runs commands by
 * element name, answering in short text. Commands come from --do (separated by
 * `;`), from a file given with --script, or one per line on standard input.
 */
export async function runDriveCommand(args: readonly string[]): Promise<number> {
  const option = (name: string): string | undefined => {
    const at = args.indexOf(name);
    return at === -1 ? undefined : args[at + 1];
  };
  const valued = new Set(["--width", "--do", "--script"]);
  const target = resolve(args.find((arg, index) => !arg.startsWith("-") && !valued.has(args[index - 1] ?? "")) ?? ".");
  if (!existsSync(target)) {
    console.error(`kadam drive: ${target} does not exist`);
    return 2;
  }
  const chrome = findChrome();
  if (chrome === null) {
    console.error("kadam drive: no Chrome, Chromium, Edge or Brave found; install one or set KADAM_CHROME to its path");
    return 2;
  }
  let script: string;
  if (option("--do") !== undefined) script = option("--do")!.split(";").join("\n");
  else if (option("--script") !== undefined) script = readFileSync(option("--script")!, "utf8");
  else if (!process.stdin.isTTY) script = readFileSync(0, "utf8");
  else script = "open /";
  const commands = script.split("\n").map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#"));

  const single = statSync(target).isFile();
  const result = single ? compileText(target, readFileSync(target, "utf8")) : compileProject({ projectRoot: target });
  const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (errors.length > 0) {
    for (const error of errors.slice(0, 10)) console.log(`error ${error.code} ${error.span.file}:${error.span.start.line}: ${error.message}${error.hint === undefined ? "" : ` (${error.hint})`}`);
    console.log("fix these first: kadam fix --first applies the suggested fixes");
    return 1;
  }
  const pages = "pages" in result ? result.pages : result.page === null ? [] : [result.page];
  const session = new DriveSession(pages, result.files, tmpdir());
  try {
    await session.start(chrome);
    if (!single) session.answers(readCannedApi(target));
    if (option("--width") !== undefined) for (const line of await session.run(`width ${option("--width")}`)) console.log(line);
    // A first command that is not `open` starts on the home page.
    const home = pages.some((page) => page.route === "/") ? "/" : pages[0]?.route ?? "/";
    if (!/^open\b/.test(commands[0] ?? "")) commands.unshift(`open ${home}`);
    let failed = false;
    for (const command of commands) {
      console.log(`> ${command}`);
      for (const line of await session.run(command)) {
        console.log(`  ${line}`);
        if (FAILED.test(line)) failed = true;
      }
    }
    return failed ? 1 : 0;
  } finally {
    session.close();
  }
}
