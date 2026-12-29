import { expect, test } from "vitest";
import type { Correction } from "./pattern-correction.js";
import { rangePattern, type RangeCommit } from "./range-pattern.js";

const MIGRATION = "migrations/V4__add_note.sql";

function commit(
  sha: string,
  subject: string,
  pattern: string | undefined,
  rest: Partial<Pick<RangeCommit, "changedPaths" | "newFlags">> & {
    identity?: string;
  } = {},
): RangeCommit {
  const trailers = [
    ...(pattern === undefined ? [] : [`Safety-pattern: ${pattern}`]),
    ...(rest.identity === undefined ? [] : [`Identity-test: ${rest.identity}`]),
  ];
  return {
    sha,
    message: `${subject}\n\n${trailers.join("\n")}\n`,
    changedPaths: rest.changedPaths ?? ["src/app.ts"],
    newFlags: rest.newFlags ?? [],
  };
}

const migrationCommit = commit(
  "aaaaaaa1111",
  "feat: add the note column",
  "expand-contract",
  { changedPaths: [MIGRATION, "src/note.ts"] },
);
const flagCommit = commit(
  "bbbbbbb2222",
  "feat: add the checkout flag",
  "feature-flagged",
  {
    changedPaths: ["flags.yaml", "src/checkout.ts"],
    newFlags: ["leads.new-checkout"],
  },
);
const testCommit = commit(
  "ccccccc3333",
  "test: fix the note spec",
  "no-behaviour-change",
  { changedPaths: ["src/note.spec.ts"] },
);

test("a range with an expand-contract migration commit then a feature-flagged flag commit passes, and holds expand-contract", () => {
  expect(rangePattern([migrationCommit, flagCommit], false)).toEqual({
    failures: [],
    pattern: "expand-contract",
  });
});

test("the same two commits pass in the other order, and hold expand-contract", () => {
  expect(rangePattern([flagCommit, migrationCommit], false)).toEqual({
    failures: [],
    pattern: "expand-contract",
  });
});

test("a last commit that changes only tests under no-behaviour-change passes beside the earlier commits", () => {
  expect(
    rangePattern([migrationCommit, flagCommit, testCommit], false),
  ).toEqual({ failures: [], pattern: "expand-contract" });
});

test("the range holds the strongest pattern of its commits when no commit is expand-contract", () => {
  expect(rangePattern([testCommit, flagCommit, testCommit], false)).toEqual({
    failures: [],
    pattern: "feature-flagged",
  });
});

test("a commit in the middle that adds a migration under feature-flagged fails, and the failure names that commit", () => {
  const middle = commit(
    "ddddddd4444",
    "feat: add the audit table",
    "feature-flagged",
    { changedPaths: ["migrations/V5__audit.sql"] },
  );
  const report = rangePattern([flagCommit, middle, testCommit], false);
  expect(report.failures).toEqual([
    "commit ddddddd (feat: add the audit table): a migration under migrations/ needs the safety pattern expand-contract, not feature-flagged",
  ]);
  expect(report.pattern).toBeUndefined();
});

test("a commit in the middle with no Safety-pattern trailer fails, and the failure names that commit", () => {
  const middle = commit("eeeeeee5555", "fix: tidy the form", undefined);
  const report = rangePattern([migrationCommit, middle, testCommit], false);
  expect(report.failures).toEqual([
    "commit eeeeeee (fix: tidy the form): this commit has no Safety-pattern trailer; add one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction",
  ]);
  expect(report.pattern).toBeUndefined();
});

test("each failing commit is named, and a passing commit adds no failure", () => {
  const noFlag = commit("fffffff6666", "feat: add a flag", "dark-launched", {
    newFlags: ["leads.dark"],
  });
  const noTrailer = commit("1111111aaaa", "fix: a", undefined);
  const report = rangePattern([noFlag, migrationCommit, noTrailer], false);
  expect(report.failures).toEqual([
    "commit fffffff (feat: add a flag): a new flag (leads.dark) needs the safety pattern feature-flagged, not dark-launched",
    "commit 1111111 (fix: a): this commit has no Safety-pattern trailer; add one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction",
  ]);
});

test("a source change under no-behaviour-change passes with the identity source on when its own commit names a test it changed", () => {
  const refactor = commit(
    "2222222bbbb",
    "refactor: name the scheme",
    "no-behaviour-change",
    {
      changedPaths: ["src/scheme.ts", "src/scheme.spec.ts"],
      identity: "src/scheme.spec.ts",
    },
  );
  expect(rangePattern([flagCommit, refactor], true)).toEqual({
    failures: [],
    pattern: "feature-flagged",
  });
});

test("an Identity-test trailer on an earlier commit does not cover a later commit's source change", () => {
  const first = commit("3333333cccc", "refactor: one", "no-behaviour-change", {
    changedPaths: ["src/one.ts", "src/one.spec.ts"],
    identity: "src/one.spec.ts",
  });
  const second = commit("4444444dddd", "refactor: two", "no-behaviour-change", {
    changedPaths: ["src/two.ts", "src/two.spec.ts"],
  });
  expect(rangePattern([first, second], true).failures).toEqual([
    "commit 4444444 (refactor: two): no-behaviour-change changed src/two.ts, which is not a test or a doc, and this commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>",
  ]);
});

test("with the identity source off, a source change under no-behaviour-change fails in the commit that made it", () => {
  const refactor = commit(
    "5555555eeee",
    "refactor: three",
    "no-behaviour-change",
    { changedPaths: ["src/three.ts"] },
  );
  expect(rangePattern([flagCommit, refactor], false).failures).toEqual([
    "commit 5555555 (refactor: three): no-behaviour-change allows only tests and docs; these changed files are not: src/three.ts",
  ]);
});

const LISTED_SHA = "1481b27754e9de7a252040be6bf73ee9e263689f";
const LISTED_SOURCE = "schema/factory.schema.json";
const LISTED_TEST = "schema/check.test.mjs";

test("refuses a commit with a listed sha and no Identity-test trailer, even when its change adds the listed test file", () => {
  const lane = commit(
    LISTED_SHA,
    "feat: add the factory schema",
    "no-behaviour-change",
    { changedPaths: [LISTED_SOURCE, LISTED_TEST] },
  );
  expect(rangePattern([lane], true).failures).toEqual([
    `commit 1481b27 (feat: add the factory schema): no-behaviour-change changed ${LISTED_SOURCE}, which is not a test or a doc, and this commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`,
  ]);
});

const UNDERCURRENT_SHA = "cc4ecb99e751ea665983b44a575dc64ee409974e";
const UNDERCURRENT_SUBJECT =
  "build(undercurrent): move the page server to Spring Boot 4.1.4 and a newer JDK base image (#9309)";
const UNDERCURRENT_TICKET = "https://github.com/corekraft/kore/issues/9736";
const UNDERCURRENT_TEST = "tests/bff-build.test.mjs";
const UNDERCURRENT_WARNING = `commit cc4ecb9 (${UNDERCURRENT_SUBJECT}): Identity-test supplied as ${UNDERCURRENT_TEST} by correction ${UNDERCURRENT_TICKET}`;
const UNDERCURRENT_PATHS = [
  "bff/build.gradle.kts",
  "image-secret-scan-accepted.json",
  UNDERCURRENT_TEST,
];
const identityCorrection: Correction = {
  sha: UNDERCURRENT_SHA,
  identityTest: UNDERCURRENT_TEST,
  ticket: UNDERCURRENT_TICKET,
};
const undercurrentBuild = (paths = UNDERCURRENT_PATHS) =>
  commit(UNDERCURRENT_SHA, UNDERCURRENT_SUBJECT, "no-behaviour-change", {
    changedPaths: paths,
  });

test("the range that holds the Undercurrent build commit fails for its missing Identity-test line without the recorded correction", () => {
  expect(rangePattern([undercurrentBuild()], true).failures).toEqual([
    `commit cc4ecb9 (${UNDERCURRENT_SUBJECT}): no-behaviour-change changed bff/build.gradle.kts, image-secret-scan-accepted.json, which are not a test or a doc, and this commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`,
  ]);
});

test("a range of one commit holds the Undercurrent build commit and passes when the recorded correction supplies its Identity-test path", () => {
  expect(
    rangePattern([undercurrentBuild()], true, [identityCorrection]),
  ).toEqual({
    failures: [],
    pattern: "no-behaviour-change",
    warnings: [UNDERCURRENT_WARNING],
  });
});

test("a range of two commits passes when the recorded correction supplies the Identity-test path of the earlier commit", () => {
  const later = commit("aaaaaaa9999", "fix: tidy the bff", "feature-flagged", {
    changedPaths: ["bff/App.java"],
  });
  expect(
    rangePattern([undercurrentBuild(), later], true, [identityCorrection]),
  ).toEqual({
    failures: [],
    pattern: "feature-flagged",
    warnings: [UNDERCURRENT_WARNING],
  });
});

test("an Identity-test correction on an unchanged path fails and gives no warning", () => {
  const build = undercurrentBuild([
    "bff/build.gradle.kts",
    "tests/other.test.mjs",
  ]);
  const report = rangePattern([build], true, [identityCorrection]);
  expect(report.failures).toEqual([
    `commit cc4ecb9 (${UNDERCURRENT_SUBJECT}): no-behaviour-change changed bff/build.gradle.kts, which is not a test or a doc, and the identityTest entry for commit ${UNDERCURRENT_SHA} (${UNDERCURRENT_TICKET}) names ${UNDERCURRENT_TEST}, which this change does not add or change; fix that entry in tools/kore/src/delivery/pattern-correction.ts to name a test file in the change`,
  ]);
  expect(report.warnings).toBeUndefined();
});

test("an Identity-test correction on a non-test path fails and gives no warning", () => {
  const nonTest: Correction = {
    ...identityCorrection,
    identityTest: "bff/build.gradle.kts",
  };
  const report = rangePattern([undercurrentBuild()], true, [nonTest]);
  expect(report.failures).toEqual([
    `commit cc4ecb9 (${UNDERCURRENT_SUBJECT}): no-behaviour-change changed bff/build.gradle.kts, image-secret-scan-accepted.json, which are not a test or a doc, and the identityTest entry for commit ${UNDERCURRENT_SHA} (${UNDERCURRENT_TICKET}) names bff/build.gradle.kts, which is not a test file; fix that entry in tools/kore/src/delivery/pattern-correction.ts to name a spec or test file`,
  ]);
  expect(report.warnings).toBeUndefined();
});

test("refuses an Identity-test correction for a commit that already has an Identity-test trailer", () => {
  const build = commit(
    UNDERCURRENT_SHA,
    UNDERCURRENT_SUBJECT,
    "no-behaviour-change",
    {
      changedPaths: [...UNDERCURRENT_PATHS, "tests/other.test.mjs"],
      identity: "tests/other.test.mjs",
    },
  );
  expect(rangePattern([build], true, [identityCorrection])).toEqual({
    failures: [
      `pattern correction ${UNDERCURRENT_SHA}: the commit already has an Identity-test trailer (tests/other.test.mjs); remove the identityTest entry ${UNDERCURRENT_TICKET}`,
    ],
    pattern: undefined,
  });
});

test("a correction gives its right pattern to its commit, and the right pattern runs through every rule", () => {
  const corrected = commit(
    "d".repeat(40),
    "feat: add the note column",
    "branch-by-abstraction",
    {
      changedPaths: [MIGRATION, "src/note.ts"],
    },
  );
  const correction = {
    sha: "d".repeat(40),
    wrong: "branch-by-abstraction",
    right: "expand-contract",
    ticket: "https://github.com/corekraft/kore/issues/9275",
  };
  expect(rangePattern([corrected], false, [correction])).toEqual({
    failures: [],
    pattern: "expand-contract",
  });
  const flagged = commit(
    "e".repeat(40),
    "feat: add the flag",
    "branch-by-abstraction",
    {
      changedPaths: [MIGRATION],
      newFlags: ["leads.new-checkout"],
    },
  );
  expect(
    rangePattern([flagged], false, [
      { ...correction, sha: "e".repeat(40), right: "feature-flagged" },
    ]).failures,
  ).toEqual([
    `commit eeeeeee (feat: add the flag): a migration under migrations/ needs the safety pattern expand-contract, not feature-flagged`,
  ]);
});
