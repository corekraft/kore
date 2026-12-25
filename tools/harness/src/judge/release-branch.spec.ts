import { expect, test } from "vitest";
import { RELEASE_BRANCH } from "./release-branch.ts";

test("the release branch is the one release-please opens its release pull request from", () => {
  expect(RELEASE_BRANCH).toBe("release-please--branches--main");
});
