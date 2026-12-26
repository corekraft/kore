import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  PATTERN_CORRECTIONS,
  correctedPattern,
  correctionFailures,
  correctionWarning,
  type PatternCorrection,
} from "./pattern-correction.js";

const SHA = "4f7efd2d61038ea135003b6fe5120ad3eabd7430";
const OTHER_SHA = "1111111111111111111111111111111111111111";
const correction: PatternCorrection = {
  sha: SHA,
  wrong: "branch-by-abstraction",
  right: "feature-flagged",
  ticket: "https://github.com/corekraft/kore/issues/9275",
};

test("the list holds the one correction of the agent-runtime credential filter, and it is valid", () => {
  expect(PATTERN_CORRECTIONS).toEqual([correction]);
  expect(correctionFailures(PATTERN_CORRECTIONS)).toEqual([]);
});

test("a correction gives its right pattern to the commit with its full sha and its wrong trailer", () => {
  expect(correctedPattern([correction], SHA, "branch-by-abstraction")).toEqual(
    correction,
  );
});

test("a commit with the sha of a correction but another trailer gets no correction", () => {
  expect(correctedPattern([correction], SHA, "feature-flagged")).toBe(
    undefined,
  );
  expect(correctedPattern([correction], SHA, undefined)).toBe(undefined);
});

test("a commit with the wrong trailer of a correction but another sha gets no correction", () => {
  expect(
    correctedPattern([correction], OTHER_SHA, "branch-by-abstraction"),
  ).toBe(undefined);
});

test("refuses a short sha, and a sha that is not 40 lower-case hex", () => {
  expect(correctionFailures([{ ...correction, sha: SHA.slice(0, 7) }])).toEqual(
    [
      `pattern correction ${SHA.slice(0, 7)}: the sha must be the full 40 lower-case hex commit id; got "${SHA.slice(0, 7)}". Use the full sha from git rev-parse`,
    ],
  );
  const upper = SHA.toUpperCase();
  expect(correctionFailures([{ ...correction, sha: upper }])).toEqual([
    `pattern correction ${upper}: the sha must be the full 40 lower-case hex commit id; got "${upper}". Use the full sha from git rev-parse`,
  ]);
});

test("refuses a sha that is listed twice, and the commit is then corrected by neither entry", () => {
  const failures = correctionFailures([correction, { ...correction }]);
  expect(failures).toEqual([
    `pattern correction ${SHA}: the sha is listed more than once; keep one entry`,
  ]);
  expect(
    correctedPattern(
      [correction, { ...correction }],
      SHA,
      "branch-by-abstraction",
    ),
  ).toBe(undefined);
});

test("refuses a right pattern that is not an accepted pattern", () => {
  expect(correctionFailures([{ ...correction, right: "dark-ish" }])).toEqual([
    `pattern correction ${SHA}: the right pattern must be one of no-behaviour-change, feature-flagged, dark-launched, expand-contract, branch-by-abstraction; got "dark-ish"`,
  ]);
});

test("refuses a correction whose wrong and right pattern are equal", () => {
  expect(
    correctionFailures([
      { ...correction, wrong: "feature-flagged", right: "feature-flagged" },
    ]),
  ).toEqual([
    `pattern correction ${SHA}: the wrong and right pattern are both feature-flagged; a correction changes the pattern`,
  ]);
});

test("refuses an empty ticket", () => {
  expect(correctionFailures([{ ...correction, ticket: "  " }])).toEqual([
    `pattern correction ${SHA}: the ticket is empty; name the issue that records the correction`,
  ]);
});

test("the warning names the commit, the wrong pattern, the right pattern and the ticket", () => {
  expect(correctionWarning(correction, "feat: add the flag")).toBe(
    `commit 4f7efd2 (feat: add the flag): safety pattern corrected from branch-by-abstraction to feature-flagged by correction ${correction.ticket}`,
  );
});

const repository = fileURLToPath(new URL("../../../../", import.meta.url));

function git(args: string[]): string {
  const result = spawnSync("git", ["-C", repository, ...args], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `the correction spec could not run git ${args.join(" ")}: ${result.stderr.trim()}`,
    );
  }
  return result.stdout.trim();
}

function namesCommit(sha: string): boolean {
  const result = spawnSync(
    "git",
    ["-C", repository, "cat-file", "-t", `${sha}^{commit}`],
    { encoding: "utf8" },
  );
  return result.status === 0 && result.stdout.trim() === "commit";
}

const SHALLOW =
  "the repository is a shallow clone, so the corrections cannot be checked against history; fetch the full history with fetch-depth: 0 before this spec runs";

test("the history is full, so each correction can name its commit", () => {
  expect(git(["rev-parse", "--is-shallow-repository"]), SHALLOW).toBe("false");
});

test.each(PATTERN_CORRECTIONS)(
  "the correction of $sha names a commit of this repository",
  ({ sha }) => {
    expect(namesCommit(sha), `${sha} names no commit; ${SHALLOW}`).toBe(true);
  },
);

test("a sha that this repository does not hold names no commit", () => {
  expect(namesCommit("0".repeat(40))).toBe(false);
});
