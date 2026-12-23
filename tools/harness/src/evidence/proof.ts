import { noTestOf } from "./no-test.js";
import type { Run } from "./section.js";

const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;

const KOTLIN_TEST_FILE = /(?:Test|Tests|Spec)\.kt$/;

const TEST_DIR = /(?:^|\/)src\/test\//;

const MISSING_IMPORT = [
  /Cannot find (?:module|package)\b/,
  /ERR_MODULE_NOT_FOUND/,
  /Failed to (?:load url|resolve import)/i,
  /Module not found/i,
  /does not provide an export named/,
  /has no exported member/,
];

const ASSERTION = /AssertionError|\bexpect\(|\bexpected\b/i;

const SHELL_NOT_FOUND = /command not found|: not found\b/;

const MISSING_NAME =
  /([^\s:'"`]+): (?:command not found|not found|Permission denied)/;

const NO_MATCH = [
  /No test files found/,
  /No tests found/,
  /^\s*Tests\s+\d+ skipped \(\d+\)\s*$/m,
];

export type ProofVerdict =
  "no-match" | "passes" | "not-run" | "not-enough" | "proves";

export function verdictOf(run: Run): ProofVerdict {
  if (
    noTestOf(run) !== undefined ||
    NO_MATCH.some((pattern) => pattern.test(run.output))
  ) {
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

export function testFilesOf(paths: readonly string[]): string[] {
  return paths.filter(
    (path) =>
      TEST_FILE.test(path) ||
      KOTLIN_TEST_FILE.test(path) ||
      TEST_DIR.test(path),
  );
}
