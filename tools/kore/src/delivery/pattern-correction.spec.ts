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
const UNDER_CURRENT_SHA = "cc4ecb99e751ea665983b44a575dc64ee409974e";
const identityCorrection = {
  sha: UNDER_CURRENT_SHA,
  identityTest: "tests/bff-build.test.mjs",
  ticket: "https://github.com/corekraft/kore/issues/9736",
};
const LANE_SUBJECTS_SHA = "430dcf5d4b65983c9b67af0dd21afce5b4b4ab84";
const laneIdentityCorrection = {
  sha: LANE_SUBJECTS_SHA,
  identityTest:
    "bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotLaneSubjectsTest.kt",
  ticket: "https://github.com/corekraft/kore/issues/9892",
};

test("the list holds the correction of the credential filter and the Identity-test corrections of both undercurrent commits, and all are valid", () => {
  expect(PATTERN_CORRECTIONS).toEqual([
    correction,
    identityCorrection,
    laneIdentityCorrection,
  ]);
  expect(correctionFailures(PATTERN_CORRECTIONS)).toEqual([]);
});

test("an Identity-test correction with a full sha and its ticket is valid", () => {
  expect(correctionFailures([identityCorrection])).toEqual([]);
});

test("refuses an Identity-test correction with an empty path", () => {
  expect(
    correctionFailures([{ ...identityCorrection, identityTest: "  " }]),
  ).toEqual([
    `pattern correction ${UNDER_CURRENT_SHA}: the identityTest is empty; name the test file that this commit adds or changes`,
  ]);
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
