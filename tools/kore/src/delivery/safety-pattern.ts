import { SAFETY_PATTERNS } from "./flags-manifest.js";
import { MIGRATIONS_PATH } from "./migration-paths.js";

const ACCEPTED_PATTERNS: readonly string[] = [
  ...SAFETY_PATTERNS,
  "branch-by-abstraction",
];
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
];
const TEST_OR_DOC = [...TEST_FILE, /\.md$/i, /^docs\//];
const WORKFLOW_PATH = ".github/";

export interface PatternInput {
  pattern: string | undefined;
  changedPaths: string[];
  newFlags: string[];
  identity?: { test: string | undefined; listedCover?: boolean } | undefined;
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

export function patternFailures(input: PatternInput): string[] {
  const { pattern, changedPaths, newFlags, identity } = input;
  const owner = input.owner ?? HEAD_COMMIT;
  if (pattern === undefined) {
    return [
      `${owner} has no Safety-pattern trailer; add one of ${ACCEPTED_PATTERNS.join(", ")}`,
    ];
  }
  if (!ACCEPTED_PATTERNS.includes(pattern)) {
    return [
      `Safety-pattern must be one of ${ACCEPTED_PATTERNS.join(", ")}; got "${pattern}"`,
    ];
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
  if (identity.test === undefined && identity.listedCover === true) {
    return [];
  }
  const changed = `no-behaviour-change changed ${others.join(", ")}, which ${others.length === 1 ? "is" : "are"} not a test or a doc, and`;
  if (identity.test === undefined) {
    return [
      `${changed} ${owner} has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`,
    ];
  }
  if (!TEST_FILE.some((pattern) => pattern.test(identity.test ?? ""))) {
    return [
      `${changed} the Identity-test trailer names ${identity.test}, which is not a test file; name a spec or test file`,
    ];
  }
  if (!changedPaths.includes(identity.test)) {
    return [
      `${changed} the Identity-test trailer names ${identity.test}, which this change does not add or change; name a test file in the change`,
    ];
  }
  return [];
}

export function isTestFile(path: string): boolean {
  return TEST_FILE.some((pattern) => pattern.test(path));
}

const LISTED_TEST_FILES: ReadonlyMap<string, string> = new Map([
  ["ed24068d32f8fdd21a6c533050715c2e12b30b33", "schema/check.test.mjs"],
  ["1481b27754e9de7a252040be6bf73ee9e263689f", "schema/check.test.mjs"],
  [
    "266a44834316d52bd08e2d4ede25c2f6351d9042",
    "bff/src/test/kotlin/dev/kore/bff/cockpit/LaneRecordCheckTest.kt",
  ],
]);

export function listedIdentityCover(
  sha: string,
  addedOrChangedPaths: string[],
): boolean {
  const testPath = LISTED_TEST_FILES.get(sha);
  return testPath !== undefined && addedOrChangedPaths.includes(testPath);
}

function isTestOrDoc(path: string): boolean {
  return TEST_OR_DOC.some((pattern) => pattern.test(path));
}
