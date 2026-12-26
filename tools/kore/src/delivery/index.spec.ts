import { expect, test } from "vitest";
import * as delivery from "./index.js";

test("the delivery barrel exposes exactly the eval entry, the app change check, the pull request pattern check, the migration classifier, the git source of an app, the N-1 range check, the image plan and the pattern correction list", () => {
  expect(Object.keys(delivery).sort()).toEqual([
    "PATTERN_CORRECTIONS",
    "checkAppChange",
    "checkPullRequestPattern",
    "classifyMigrationFile",
    "evaluateApp",
    "gitAppSource",
    "n1Range",
    "planAppImages",
  ]);
});
