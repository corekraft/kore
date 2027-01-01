import { expect, test } from "vitest";
import { PATTERN_CORRECTIONS } from "./pattern-correction.js";
import { rangePattern, type RangeCommit } from "./range-pattern.js";

const LANE_SHA = "430dcf5d4b65983c9b67af0dd21afce5b4b4ab84";
const LANE_SUBJECT =
  "fix(undercurrent): one refused lane subject costs only itself, and the newest subjects come first (#9700)";
const LANE_TICKET = "https://github.com/corekraft/kore/issues/9892";
const LANE_TEST =
  "bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotLaneSubjectsTest.kt";
const LANE_PATHS = [
  "bff/src/main/kotlin/dev/kore/bff/cockpit/SnapshotBlocks.kt",
  LANE_TEST,
  "frontend/src/LaneSubjectRows.tsx",
  "frontend/src/LaneSubjectRows.test.tsx",
];

function laneCommit(): RangeCommit {
  return {
    sha: LANE_SHA,
    message: `${LANE_SUBJECT}\n\nSafety-pattern: no-behaviour-change\n`,
    changedPaths: LANE_PATHS,
    newFlags: [],
  };
}

test("the range that holds the lane subjects commit fails for its missing Identity-test line without the recorded correction", () => {
  const withoutLane = PATTERN_CORRECTIONS.filter(
    (entry) => entry.sha !== LANE_SHA,
  );
  expect(rangePattern([laneCommit()], true, withoutLane).failures).toEqual([
    `commit 430dcf5 (${LANE_SUBJECT}): no-behaviour-change changed bff/src/main/kotlin/dev/kore/bff/cockpit/SnapshotBlocks.kt, frontend/src/LaneSubjectRows.tsx, which are not a test or a doc, and this commit has no Identity-test trailer; add the trailer Identity-test: <path of a test file this change adds or changes>`,
  ]);
});

test("a range of one commit holds the lane subjects commit and passes when the recorded correction supplies its Identity-test path", () => {
  expect(rangePattern([laneCommit()], true, PATTERN_CORRECTIONS)).toEqual({
    failures: [],
    pattern: "no-behaviour-change",
    warnings: [
      `commit 430dcf5 (${LANE_SUBJECT}): Identity-test supplied as ${LANE_TEST} by correction ${LANE_TICKET}`,
    ],
  });
});
