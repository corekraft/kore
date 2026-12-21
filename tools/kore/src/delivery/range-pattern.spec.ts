import { expect, test } from "vitest";
import { rangePattern, type RangeCommit } from "./range-pattern.js";

const MIGRATION = "migrations/V4__add_note.sql";

function commit(
  sha: string,
  subject: string,
  pattern: string | undefined,
  rest: Partial<
    Pick<RangeCommit, "changedPaths" | "addedOrChangedPaths" | "newFlags">
  > & {
    identity?: string;
  } = {},
): RangeCommit {
  const trailers = [
    ...(pattern === undefined ? [] : [`Safety-pattern: ${pattern}`]),
    ...(rest.identity === undefined ? [] : [`Identity-test: ${rest.identity}`]),
  ];
  const changedPaths = rest.changedPaths ?? ["src/app.ts"];
  return {
    sha,
    message: `${subject}\n\n${trailers.join("\n")}\n`,
    changedPaths,
    addedOrChangedPaths: rest.addedOrChangedPaths ?? changedPaths,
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
const LISTED_TEST = "schema/check.test.mjs";
const LISTED_SOURCE = "schema/factory.schema.json";
const LISTED_SUBJECT = "feat: add the factory schema";
const UNLISTED_FAILURE = `no-behaviour-change changed ${LISTED_SOURCE}, which is not a test or a doc, and this commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`;

test("a commit on the closed list passes with no Identity-test trailer when it adds its listed test file", () => {
  const lane = commit(LISTED_SHA, LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [LISTED_SOURCE, LISTED_TEST],
  });
  expect(rangePattern([lane], true)).toEqual({
    failures: [],
    pattern: "no-behaviour-change",
  });
});

test("a commit off the closed list fails with today's message, even when it adds the same test file", () => {
  const other = commit("9999999aaaa", LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [LISTED_SOURCE, LISTED_TEST],
  });
  expect(rangePattern([other], true).failures).toEqual([
    `commit 9999999 (${LISTED_SUBJECT}): ${UNLISTED_FAILURE}`,
  ]);
});

test("a commit on the closed list fails with today's message when its change leaves out the listed test file", () => {
  const lane = commit(LISTED_SHA, LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [LISTED_SOURCE],
  });
  expect(rangePattern([lane], true).failures).toEqual([
    `commit 1481b27 (${LISTED_SUBJECT}): ${UNLISTED_FAILURE}`,
  ]);
});

test("a commit on the closed list fails with today's message when its change only deletes the listed test file", () => {
  const lane = commit(LISTED_SHA, LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [LISTED_SOURCE, LISTED_TEST],
    addedOrChangedPaths: [LISTED_SOURCE],
  });
  expect(rangePattern([lane], true).failures).toEqual([
    `commit 1481b27 (${LISTED_SUBJECT}): ${UNLISTED_FAILURE}`,
  ]);
});

test("a commit on the closed list still fails for a migration and a new flag in its change", () => {
  const lane = commit(LISTED_SHA, LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [MIGRATION, LISTED_SOURCE, LISTED_TEST],
    newFlags: ["leads.lane"],
  });
  expect(rangePattern([lane], true).failures).toEqual([
    `commit 1481b27 (${LISTED_SUBJECT}): a migration under migrations/ needs the safety pattern expand-contract, not no-behaviour-change`,
    `commit 1481b27 (${LISTED_SUBJECT}): a new flag (leads.lane) needs the safety pattern feature-flagged, not no-behaviour-change`,
  ]);
});

test("a commit on the closed list keeps the Identity-test trailer it names, which the list does not replace", () => {
  const lane = commit(LISTED_SHA, LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [LISTED_SOURCE, LISTED_TEST],
    identity: LISTED_SOURCE,
  });
  expect(rangePattern([lane], true).failures).toEqual([
    `commit 1481b27 (${LISTED_SUBJECT}): no-behaviour-change changed ${LISTED_SOURCE}, which is not a test or a doc, and the Identity-test trailer names ${LISTED_SOURCE}, which is not a test file; name a spec or test file`,
  ]);
});

test("without the identity source, a commit on the closed list fails as it does today", () => {
  const lane = commit(LISTED_SHA, LISTED_SUBJECT, "no-behaviour-change", {
    changedPaths: [LISTED_SOURCE, LISTED_TEST],
  });
  expect(rangePattern([lane], false).failures).toEqual([
    `commit 1481b27 (${LISTED_SUBJECT}): no-behaviour-change allows only tests and docs; these changed files are not: ${LISTED_SOURCE}`,
  ]);
});
