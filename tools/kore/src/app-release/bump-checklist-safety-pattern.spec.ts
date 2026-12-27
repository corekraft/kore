import { expect, test, vi } from "vitest";
import { checkSafetyPattern } from "./bump-checklist-safety-pattern.js";

function evalResultOf(safetyPattern: string) {
  return { safetyPattern: vi.fn(async () => safetyPattern) };
}

test("safety-pattern passes when the attested pattern is feature-flagged", async () => {
  expect(await checkSafetyPattern(evalResultOf("feature-flagged"))).toEqual({
    item: "safety-pattern",
    verdict: "pass",
  });
});

test("safety-pattern keeps the pull request open and names the item when the attested pattern is not one of the four", async () => {
  expect(
    await checkSafetyPattern(evalResultOf("branch-by-abstraction")),
  ).toMatchObject({
    item: "safety-pattern",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("branch-by-abstraction"),
  });
});
