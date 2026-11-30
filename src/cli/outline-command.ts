import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { compileText } from "../compiler/compile.js";
import { compileProject } from "../compiler/project.js";
import { outlinePages } from "../compiler/outline.js";
import { formatDiagnostics } from "../core/diagnostics/format.js";
import { SourceFile } from "../core/source/source-file.js";

/**
 * D-53: `kadam outline [page.kdm | project] [--page /route]` prints each page's
 * structure, names and what each thing says or does, in a few hundred tokens.
 */
export function runOutlineCommand(args: readonly string[]): number {
  const pageAt = args.indexOf("--page");
  const only = pageAt === -1 ? null : args[pageAt + 1] ?? null;
  const target = resolve(args.find((arg, index) => !arg.startsWith("-") && (pageAt === -1 || index !== pageAt + 1)) ?? ".");
  if (!existsSync(target)) {
    console.error(`kadam outline: ${target} does not exist`);
    return 2;
  }
  const single = statSync(target).isFile();
  const result = single ? compileText(target, readFileSync(target, "utf8")) : compileProject({ projectRoot: target });
  const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (errors.length > 0) {
    const sources = single ? [new SourceFile(target, readFileSync(target, "utf8"))] : ("sources" in result ? result.sources : []);
    process.stderr.write(formatDiagnostics(errors, sources));
    return 1;
  }
  const pages = "pages" in result ? result.pages : result.page === null ? [] : [result.page];
  const chosen = only === null ? pages : pages.filter((page) => page.route === only || page.route === `${only}/` || page.title === only);
  if (chosen.length === 0) {
    console.error(`kadam outline: no page ${JSON.stringify(only)}; pages: ${pages.map((page) => page.route).join(", ")}`);
    return 2;
  }
  process.stdout.write(outlinePages(chosen));
  return 0;
}
