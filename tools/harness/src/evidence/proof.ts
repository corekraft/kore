// What a named test proves when it runs at a pull request's merge base with only the test files applied (ADR 0195).
import type { Run } from "./section.js";

/** A test file by its name: `.spec` or `.test` before a JavaScript or TypeScript extension. */
const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;

/** The failure text of a test that could not load what it imports: a missing import or module, not an assertion. */
const MISSING_IMPORT = [
  /Cannot find (?:module|package)\b/,
  /ERR_MODULE_NOT_FOUND/,
  /Failed to (?:load url|resolve import)/i,
  /Module not found/i,
  /does not provide an export named/,
  /has no exported member/,
];

/** Failure text that asserts on a value, which a missing import never prints. */
const ASSERTION = /AssertionError|\bexpect\(|\bexpected\b/i;

const SHELL_NOT_FOUND = /command not found|: not found\b/;

const MISSING_NAME =
  /([^\s:'"`]+): (?:command not found|not found|Permission denied)/;

/**
 * The output of a run that matched no test: vitest found no test file for the name, or every test it
 * found was skipped (a name filter that matches nothing). Jest's "No tests found" is the same miss.
 * A file that failed to load keeps its summary's "no tests" and is not a miss; it is a missing import.
 */
const NO_MATCH = [
  /No test files found/,
  /No tests found/,
  /^\s*Tests\s+\d+ skipped \(\d+\)\s*$/m,
];

/**
 * What a named test proves at the merge base: `no-match` when the name matched no test, so it never
 * proves the change, whatever its exit code; `passes` when it exits 0, so it does not prove the
 * change; `not-run` when the shell could not start it (exit 126 or 127, or a command not found), so
 * its assertions never ran; `not-enough` when it fails only because an import or module is missing;
 * `proves` when it fails any other way. A failure that also asserts on a value is `proves`, so a
 * missing module or command beside a real assertion is never read as no evidence.
 */
export type ProofVerdict =
  "no-match" | "passes" | "not-run" | "not-enough" | "proves";

export function verdictOf(run: Run): ProofVerdict {
  if (NO_MATCH.some((pattern) => pattern.test(run.output))) {
    return "no-match";
  }
  if (run.code === 0) {
    return "passes";
  }
  const unrun =
    run.code === 126 || run.code === 127 || SHELL_NOT_FOUND.test(run.output);
  if (unrun && !ASSERTION.test(run.output)) {
    return "not-run";
  }
  const missing = MISSING_IMPORT.some((pattern) => pattern.test(run.output));
  return missing && !ASSERTION.test(run.output) ? "not-enough" : "proves";
}

export function missingCommandOf(run: Run): string {
  return MISSING_NAME.exec(run.output)?.[1] ?? run.command;
}

/** The test files among a change's paths, kept in the order given. */
export function testFilesOf(paths: readonly string[]): string[] {
  return paths.filter((path) => TEST_FILE.test(path));
}
