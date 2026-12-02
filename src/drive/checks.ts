// D-54: saved checks. `checks/*.check` holds drive steps, one per line; `kadam test`
// and the MCP tool `kadam_test` run them and say one line when everything passes.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import type { DriveSession } from "./session.js";

/** A step answer that means the step failed. */
export const FAILED = /^(problem:|cannot |failed:|nothing on |no page |I don't know |several things say |expect needs )/;

export interface CheckFile {
  readonly path: string;
  readonly steps: readonly { readonly line: number; readonly text: string }[];
}

/** The project's saved checks, by file name. */
export function readChecks(projectRoot: string): CheckFile[] {
  const folder = join(projectRoot, "checks");
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return [];
  return readdirSync(folder).filter((name) => name.endsWith(".check")).sort().map((name) => {
    const path = join(folder, name);
    const steps = readFileSync(path, "utf8").split("\n").map((text, index) => ({ line: index + 1, text: text.trim() }))
      .filter((step) => step.text !== "" && !step.text.startsWith("#"));
    return { path: relative(projectRoot, path), steps };
  });
}

export interface CheckRun {
  readonly failed: boolean;
  /** One line when everything passed; otherwise the failures, each with what drive saw. */
  readonly lines: readonly string[];
}

/** Runs every check in one browser. A file stops at its first failing step. */
export async function runChecks(session: DriveSession, checks: readonly CheckFile[], home: string, width = 1280): Promise<CheckRun> {
  if (checks.length === 0) {
    return { failed: true, lines: ["no saved checks: add checks/<name>.check with drive steps, one per line, for example: click \"Checkout\" then expect checkoutDialog open"] };
  }
  const lines: string[] = [];
  let expectations = 0;
  let failures = 0;
  for (const check of checks) {
    await session.run(`width ${width}`);
    const steps = /^open\b/.test(check.steps[0]?.text ?? "") ? check.steps : [{ line: 0, text: `open ${home}` }, ...check.steps];
    for (const step of steps) {
      if (/^expect\b/.test(step.text)) expectations += 1;
      const said = await session.run(step.text);
      const bad = said.filter((line) => FAILED.test(line));
      if (bad.length > 0) {
        failures += 1;
        lines.push(`${check.path}:${step.line}: ${step.text}`, ...said.map((line) => `  ${line}`));
        break;
      }
    }
  }
  const files = `${checks.length} check${checks.length === 1 ? "" : "s"}`;
  const expected = `${expectations} expectation${expectations === 1 ? "" : "s"}`;
  if (failures === 0) return { failed: false, lines: [`kadam test: ${files}, ${expected}, all passed`] };
  return { failed: true, lines: [...lines, `kadam test: ${failures} of ${files} failed`] };
}

/**
 * D-56: checks/api.json, canned answers from a stand-in backend while driving
 * and testing: { "GET /api/products": [ ... ], "POST /api/orders": { "status": 201, "body": {} } }.
 * A value with a numeric "status" is the status and body; anything else is a 200 body.
 */
export function readCannedApi(projectRoot: string): Map<string, { status: number; body: unknown }> {
  const path = join(projectRoot, "checks", "api.json");
  const answers = new Map<string, { status: number; body: unknown }>();
  if (!existsSync(path)) return answers;
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return answers;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return answers;
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const match = /^(GET|POST|PUT|PATCH|DELETE) (\/\S*)$/.exec(key);
    if (match === null) continue;
    const full = typeof value === "object" && value !== null && !Array.isArray(value) && typeof (value as { status?: unknown }).status === "number";
    answers.set(`${match[1]} ${match[2]}`, full ? { status: (value as { status: number }).status, body: (value as { body?: unknown }).body ?? null } : { status: 200, body: value });
  }
  return answers;
}
