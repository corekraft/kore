import { expect, test } from "vitest";
import * as delivery from "./index.js";

test("the delivery barrel exposes exactly the eval entry, the app change check, the pull request pattern check, the migration classifier, the git source of an app, the N-1 range check and the image plan", () => {
  expect(Object.keys(delivery).sort()).toEqual([
    "checkAppChange",
    "checkPullRequestPattern",
    "classifyMigrationFile",
    "evaluateApp",
    "gitAppSource",
    "n1Range",
    "planAppImages",
  ]);
});
