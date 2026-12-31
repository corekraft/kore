import { ACCEPTED_PATTERNS, ACTIVATION } from "./safety-patterns.js";
import { MIGRATIONS_PATH } from "./migration-paths.js";

const STRENGTH: readonly string[] = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "branch-by-abstraction",
  "expand-contract",
];
const HEAD_COMMIT = "the head commit";
const TRAILER = /^Safety-pattern:[ \t]*(\S+)[ \t]*$/im;
const IDENTITY_TRAILER = /^Identity-test:[ \t]*(\S+)[ \t]*$/im;
const TEST_FILE = [
  /(^|\/)(tests?|__tests__)\//,
  /\.(spec|test)\.[cm]?[jt]sx?$/,
  /(^|\/)test_[^/]+\.py$/,
];
const TEST_OR_DOC = [...TEST_FILE, /\.md$/i, /^docs\//];
const WORKFLOW_PATH = ".github/";

export interface IdentityInput {
  test: string | undefined;
  correction?: { sha: string; ticket: string } | undefined;
}

export interface PatternInput {
  pattern: string | undefined;
  changedPaths: string[];
  newFlags: string[];
  identity?: IdentityInput | undefined;
  owner?: string | undefined;
}

export function strongestPattern(patterns: string[]): string | undefined {
  return patterns.reduce<string | undefined>(
    (strongest, pattern) =>
      strongest === undefined ||
      STRENGTH.indexOf(pattern) > STRENGTH.indexOf(strongest)
        ? pattern
        : strongest,
    undefined,
  );
}

export function safetyTrailer(message: string): string | undefined {
  return TRAILER.exec(message)?.[1];
}

export function identityTrailer(message: string): string | undefined {
  return IDENTITY_TRAILER.exec(message)?.[1];
}

export function refusedPattern(pattern: string): string {
  return `Safety-pattern must be one of ${ACCEPTED_PATTERNS.join(", ")}; got "${pattern}"`;
}

export function patternFailures(input: PatternInput): string[] {
  const { pattern, changedPaths, newFlags, identity } = input;
  const owner = input.owner ?? HEAD_COMMIT;
  if (pattern === undefined) {
    return [
      `${owner} has no Safety-pattern trailer; add one of ${ACCEPTED_PATTERNS.join(", ")}`,
    ];
  }
  if (pattern === ACTIVATION) {
    return activationFailures(changedPaths, owner);
  }
  if (!ACCEPTED_PATTERNS.includes(pattern)) {
    return [refusedPattern(pattern)];
  }
  const failures: string[] = [];
  const migrates = changedPaths.some((path) =>
    path.startsWith(MIGRATIONS_PATH),
  );
  if (migrates && pattern !== "expand-contract") {
    failures.push(
      `a migration under ${MIGRATIONS_PATH} needs the safety pattern expand-contract, not ${pattern}`,
    );
  }
  const coveredByMigration = migrates && pattern === "expand-contract";
  if (
    newFlags.length > 0 &&
    pattern !== "feature-flagged" &&
    !coveredByMigration
  ) {
    failures.push(
      `a new flag (${newFlags.join(", ")}) needs the safety pattern feature-flagged, not ${pattern}`,
    );
  }
  if (pattern === "no-behaviour-change") {
    failures.push(...noBehaviourChangeFailures(changedPaths, identity, owner));
  }
  return failures;
}

function activationFailures(changedPaths: string[], owner: string): string[] {
  const others = changedPaths.filter((path) => !isTestOrDoc(path));
  return others.length === 0
    ? []
    : [
        `${ACTIVATION} only turns a flag on, and ${owner} also changes ${others.join(", ")}; put the change in its own pull request with the safety pattern that fits it`,
      ];
}

function noBehaviourChangeFailures(
  changedPaths: string[],
  identity: PatternInput["identity"],
  owner: string,
): string[] {
  const others = changedPaths.filter(
    (path) =>
      !isTestOrDoc(path) &&
      !(identity !== undefined && path.startsWith(WORKFLOW_PATH)),
  );
  if (others.length === 0) {
    return [];
  }
  if (identity === undefined) {
    return [
      `no-behaviour-change allows only tests and docs; these changed files are not: ${others.join(", ")}`,
    ];
  }
  const changed = `no-behaviour-change changed ${others.join(", ")}, which ${others.length === 1 ? "is" : "are"} not a test or a doc, and`;
  if (identity.test === undefined) {
    return [
      `${changed} ${owner} has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`,
    ];
  }
  const names =
    identity.correction === undefined
      ? `the Identity-test trailer names ${identity.test}`
      : `the identityTest entry for commit ${identity.correction.sha} (${identity.correction.ticket}) names ${identity.test}`;
  const fix =
    identity.correction === undefined
      ? "name"
      : "fix that entry in tools/kore/src/delivery/pattern-correction.ts to name";
  if (!TEST_FILE.some((pattern) => pattern.test(identity.test ?? ""))) {
    return [
      `${changed} ${names}, which is not a test file; ${fix} a spec or test file`,
    ];
  }
  if (!changedPaths.includes(identity.test)) {
    return [
      `${changed} ${names}, which this change does not add or change; ${fix} a test file in the change`,
    ];
  }
  return [];
}

function isTestOrDoc(path: string): boolean {
  return TEST_OR_DOC.some((pattern) => pattern.test(path));
}
