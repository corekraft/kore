import { expect, test } from "vitest";
import { appliedRevisionValues } from "./applied-revision-values.js";

const commit = "0123456789abcdef0123456789abcdef01234567";

test("with applied-revision-header on and a commit passed, the delivery values carry the commit, so the config delivery chart can set the revision parameter", () => {
  expect(
    appliedRevisionValues(
      { features: { "applied-revision-header": true } },
      commit,
    ),
  ).toEqual({ appliedCommit: commit });
});

test("with applied-revision-header off, the delivery values carry no commit even when one is passed, so the render stays unchanged", () => {
  expect(
    appliedRevisionValues(
      { features: { "applied-revision-header": false } },
      commit,
    ),
  ).toEqual({});
});

test("with applied-revision-header on and no commit passed, the delivery values carry no commit", () => {
  expect(
    appliedRevisionValues(
      { features: { "applied-revision-header": true } },
      undefined,
    ),
  ).toEqual({});
});
