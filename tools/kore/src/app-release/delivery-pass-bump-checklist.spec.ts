import { expect, test, vi } from "vitest";
import { bumpChecklistFlag } from "./bump-checklist-gate.js";
import type { ChecklistChecks } from "./bump-checklist-merge.js";
import { failed, passed, type ChecklistItem } from "./bump-checklist-result.js";
import { bumpChecklistPart } from "./delivery-pass-bump-checklist.js";

const checklistItems: ChecklistItem[] = [
  "diff-scope",
  "signer-trusted",
  "signature-and-attestations",
  "attested-repository",
  "version-greater",
  "digest-not-rejected",
  "registry-holds-digest",
  "flags-default-off",
  "safety-pattern",
];

function passingChecks(): ChecklistChecks {
  const checks = {} as ChecklistChecks;
  for (const item of checklistItems) {
    checks[item] = () => passed(item);
  }
  return checks;
}

function environment(features: Record<string, boolean>) {
  return { name: "nonprod", features };
}

test("skips the checklist with the reason flag off and runs no check while the checklist flag is off", async () => {
  const checks = passingChecks();
  const diffScope = vi.fn(checks["diff-scope"]);
  checks["diff-scope"] = diffScope;
  expect(await bumpChecklistPart(environment({}), checks)).toEqual({
    state: "skipped",
    reason: "flag off",
    flag: bumpChecklistFlag,
  });
  expect(diffScope).not.toHaveBeenCalled();
});

test("decides a pass with every item's result when every check passes", async () => {
  const outcome = await bumpChecklistPart(
    environment({ [bumpChecklistFlag]: true }),
    passingChecks(),
  );
  expect(outcome).toEqual({
    state: "decided",
    decision: {
      verdict: "pass",
      results: checklistItems.map((item) => passed(item)),
    },
  });
});

test("refuses the bump with the failed check's reason when one check fails", async () => {
  const checks = passingChecks();
  checks["diff-scope"] = () =>
    failed(
      "diff-scope",
      "the diff changes a file outside the release. To fix: remove it.",
    );
  expect(
    await bumpChecklistPart(environment({ [bumpChecklistFlag]: true }), checks),
  ).toEqual({
    state: "refused",
    reason:
      "the bump checklist holds the bump, because 1 check failed. the diff changes a file outside the release. To fix: remove it.",
  });
});

test("refuses the bump with every failed check's reason when several checks fail", async () => {
  const checks = passingChecks();
  checks["signer-trusted"] = () =>
    failed("signer-trusted", "the signer is not trusted.");
  checks["safety-pattern"] = () =>
    failed("safety-pattern", "the safety pattern is missing.");
  const outcome = await bumpChecklistPart(
    environment({ [bumpChecklistFlag]: true }),
    checks,
  );
  expect(outcome.state).toBe("refused");
  expect(outcome).toHaveProperty(
    "reason",
    expect.stringContaining("the signer is not trusted."),
  );
  expect(outcome).toHaveProperty(
    "reason",
    expect.stringContaining("the safety pattern is missing."),
  );
});

test("counts the checklist as off when its flag cannot be read", async () => {
  const unreadable = {
    name: "nonprod",
    get features(): Record<string, boolean> {
      throw new Error("the features of nonprod could not be read");
    },
  };
  expect(await bumpChecklistPart(unreadable, passingChecks())).toEqual({
    state: "skipped",
    reason: "flag off",
    flag: bumpChecklistFlag,
  });
});
