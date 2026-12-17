import { expect, test } from "vitest";
import * as delivery from "./index.js";

test("the delivery barrel exposes exactly the eval entry, the app change check, the pull request pattern check, the migration classifier, the git source of an app, the N-1 range check, the image plan, the attestation predicate types, the safety patterns, the safety pattern check and the candidate version rule", () => {
  expect(Object.keys(delivery).sort()).toEqual([
    "PREDICATE_TYPES",
    "SAFETY_PATTERNS",
    "VERSION",
    "checkAppChange",
    "checkPullRequestPattern",
    "classifyMigrationFile",
    "evaluateApp",
    "gitAppSource",
    "isSafetyPattern",
    "n1Range",
    "planAppImages",
  ]);
});
