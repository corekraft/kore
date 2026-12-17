import { expect, test } from "vitest";
import { failed, passed } from "./bump-checklist-result.js";

test("a passed checklist item names the item and carries no reason", () => {
  expect(passed("diff-scope")).toEqual({ item: "diff-scope", verdict: "pass" });
});

test("a failed checklist item names the item, keeps the pull request open and carries the reason", () => {
  expect(failed("digest-not-rejected", "the digest is rejected")).toEqual({
    item: "digest-not-rejected",
    verdict: "fail",
    pullRequest: "open",
    reason: "the digest is rejected",
  });
});
