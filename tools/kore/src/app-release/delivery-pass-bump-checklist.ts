import { bumpChecklistFlag, checklistItemsOn } from "./bump-checklist-gate.js";
import type { ChecklistChecks } from "./bump-checklist-merge.js";
import type { ItemResult } from "./bump-checklist-result.js";
import { runChecklistItem } from "./bump-checklist-run.js";
import {
  decided,
  readFlag,
  refused,
  skipped,
  type DeliveryPassEnvironment,
  type PartOutcome,
} from "./delivery-pass-outcome.js";

export type BumpChecklistChecks = ChecklistChecks;

export type BumpChecklistDecision = { verdict: "pass"; results: ItemResult[] };

function isRan(result: ItemResult | undefined): result is ItemResult {
  return result !== undefined;
}

export async function bumpChecklistPart(
  environment: DeliveryPassEnvironment,
  checks: BumpChecklistChecks,
): Promise<PartOutcome<BumpChecklistDecision>> {
  if (!readFlag(() => checklistItemsOn(environment))) {
    return skipped(bumpChecklistFlag);
  }
  const results = await Promise.all(
    Object.values(checks).map((check) => runChecklistItem(environment, check)),
  );
  const failures = results.flatMap((result) =>
    result?.verdict === "fail" ? [result.reason] : [],
  );
  if (failures.length > 0) {
    return refused(
      `the bump checklist holds the bump, because ${failures.length} check failed. ${failures.join(" ")}`,
    );
  }
  return decided({ verdict: "pass", results: results.filter(isRan) });
}
