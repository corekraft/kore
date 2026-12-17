import { expect, test } from "vitest";
import { checkVersionGreater } from "./bump-checklist-version-greater.js";

test("version-greater passes when the candidate version is greater than the deployed one, comparing numbers and not text", () => {
  expect(checkVersionGreater("v1.10.0", "v1.9.3")).toEqual({
    item: "version-greater",
    verdict: "pass",
  });
});

test("version-greater keeps the pull request open and names the item when the candidate version equals the deployed one", () => {
  expect(checkVersionGreater("v1.2.3", "v1.2.3")).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("v1.2.3"),
  });
});

test("version-greater keeps the pull request open and names the item when the candidate version is lower than the deployed one", () => {
  expect(checkVersionGreater("v1.2.2", "v1.2.3")).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("v1.2.2"),
  });
});

test("version-greater keeps the pull request open and names the item when a version is not in the form vX.Y.Z", () => {
  expect(checkVersionGreater("1.2.4", "v1.2.3")).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("1.2.4"),
  });
});
