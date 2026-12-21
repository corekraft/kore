import { expect, test } from "vitest";
import { listedIdentityCover } from "./identity-covers.js";
import { isTestFile } from "./safety-pattern.js";

const SCHEMA_CHECK = "schema/check.test.mjs";
const LANE_RECORD_CHECK =
  "bff/src/test/kotlin/dev/kore/bff/cockpit/LaneRecordCheckTest.kt";
const FIRST_SCHEMA_COMMIT = "ed24068d32f8fdd21a6c533050715c2e12b30b33";
const SECOND_SCHEMA_COMMIT = "1481b27754e9de7a252040be6bf73ee9e263689f";
const LANE_RECORD_COMMIT = "266a44834316d52bd08e2d4ede25c2f6351d9042";
const UNLISTED_COMMIT = "a".repeat(40);

test("the first schema commit is covered when it adds or changes the schema test file", () => {
  expect(listedIdentityCover(FIRST_SCHEMA_COMMIT, [SCHEMA_CHECK])).toBe(true);
});

test("the second schema commit is covered when it adds or changes the schema test file", () => {
  expect(listedIdentityCover(SECOND_SCHEMA_COMMIT, [SCHEMA_CHECK])).toBe(true);
});

test("the lane record commit is covered when it adds or changes the lane record test file", () => {
  expect(listedIdentityCover(LANE_RECORD_COMMIT, [LANE_RECORD_CHECK])).toBe(
    true,
  );
});

test("a commit that is not on the list is not covered, even when it adds the schema test file", () => {
  expect(listedIdentityCover(UNLISTED_COMMIT, [SCHEMA_CHECK])).toBe(false);
});

test("a listed commit is not covered when its change leaves out the listed test file", () => {
  expect(listedIdentityCover(FIRST_SCHEMA_COMMIT, ["src/other.ts"])).toBe(
    false,
  );
  expect(listedIdentityCover(LANE_RECORD_COMMIT, ["src/other.ts"])).toBe(false);
});

test("the lane record commit is not covered by the schema test file, which is not its listed test file", () => {
  expect(listedIdentityCover(LANE_RECORD_COMMIT, [SCHEMA_CHECK])).toBe(false);
});

test("a listed commit is matched by its full sha, so a seven-character prefix covers nothing", () => {
  expect(
    listedIdentityCover(FIRST_SCHEMA_COMMIT.slice(0, 7), [SCHEMA_CHECK]),
  ).toBe(false);
});

test("each listed test file is a test file under the safety pattern rules", () => {
  expect(isTestFile(SCHEMA_CHECK)).toBe(true);
  expect(isTestFile(LANE_RECORD_CHECK)).toBe(true);
});
