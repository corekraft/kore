import { SAFETY_PATTERNS } from "./flags-manifest.js";
import { MIGRATIONS_PATH } from "./migration-paths.js";

const ACCEPTED_PATTERNS: readonly string[] = [
  ...SAFETY_PATTERNS,
  "branch-by-abstraction",
];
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
  identity?: { test: string | undefined } | undefined;
}

export function safetyTrailer(message: string): string | undefined {
  return TRAILER.exec(message)?.[1];
}

export function identityTrailer(message: string): string | undefined {
  return IDENTITY_TRAILER.exec(message)?.[1];
}

export function patternFailures(input: PatternInput): string[] {
  const { pattern, changedPaths, newFlags, identity } = input;
  if (pattern === undefined) {
    return [
      `the head commit has no Safety-pattern trailer; add one of ${ACCEPTED_PATTERNS.join(", ")}`,
    ];
  }
  if (!ACCEPTED_PATTERNS.includes(pattern)) {
    return [
      `Safety-pattern must be one of ${ACCEPTED_PATTERNS.join(", ")}; got "${pattern}"`,
    ];
  }
  const failures: string[] = [];
  if (
    changedPaths.some((path) => path.startsWith(MIGRATIONS_PATH)) &&
    pattern !== "expand-contract"
  ) {
    failures.push(
      `a migration under ${MIGRATIONS_PATH} needs the safety pattern expand-contract, not ${pattern}`,
    );
  }
  if (newFlags.length > 0 && pattern !== "feature-flagged") {
    failures.push(
      `a new flag (${newFlags.join(", ")}) needs the safety pattern feature-flagged, not ${pattern}`,
    );
  }
  if (pattern === "no-behaviour-change") {
    failures.push(...noBehaviourChangeFailures(changedPaths, identity));
  }
  return failures;
}

function noBehaviourChangeFailures(
  changedPaths: string[],
  identity: PatternInput["identity"],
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
      `${changed} the head commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`,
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

function isTestOrDoc(path: string): boolean {
  return TEST_OR_DOC.some((pattern) => pattern.test(path));
}
