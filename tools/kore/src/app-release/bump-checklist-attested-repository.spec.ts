import { expect, test } from "vitest";
import { checkAttestedRepository } from "./bump-checklist-attested-repository.js";

test("attested-repository passes when the attested repository equals the record's repository", () => {
  expect(
    checkAttestedRepository(
      "github.com/corekraft/undercurrent",
      "github.com/corekraft/undercurrent",
    ),
  ).toEqual({ item: "attested-repository", verdict: "pass" });
});

test("attested-repository keeps the pull request open and names the item when the attested repository differs from the record's", () => {
  expect(
    checkAttestedRepository(
      "github.com/corekraft/other",
      "github.com/corekraft/undercurrent",
    ),
  ).toMatchObject({
    item: "attested-repository",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("github.com/corekraft/other"),
  });
});
