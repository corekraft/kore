import { featureEnabled, type Environment } from "../config/index.js";
import type { ChecklistItem, ItemResult } from "./bump-checklist-result.js";

const deliveryFlag = "app-delivery";
const checklistFlag = "app-delivery-bump-checklist";

export type ChecklistCheck = () => ItemResult | Promise<ItemResult>;

export type ChecklistChecks = Record<ChecklistItem, ChecklistCheck>;

export interface MergeCommandPort {
  isMerged(pullRequest: number): Promise<boolean>;
  merge(pullRequest: number): Promise<void>;
}

export type BumpDelivery =
  | { verdict: "off" }
  | { verdict: "held"; pullRequest: number; failed: ItemResult[] }
  | { verdict: "already-merged"; pullRequest: number }
  | { verdict: "merged"; pullRequest: number }
  | { verdict: "refused"; pullRequest: number; reason: string };

function deliveryOn(environment: Pick<Environment, "features">): boolean {
  return (
    featureEnabled(environment, deliveryFlag) &&
    featureEnabled(environment, checklistFlag)
  );
}

export async function mergeBumpWhenItemsPass(
  environment: Pick<Environment, "features">,
  pullRequest: number,
  checks: ChecklistChecks,
  command: MergeCommandPort,
): Promise<BumpDelivery> {
  if (!deliveryOn(environment)) {
    return { verdict: "off" };
  }
  if (await command.isMerged(pullRequest)) {
    return { verdict: "already-merged", pullRequest };
  }
  const results = await Promise.all(
    Object.values(checks).map(async (check) => check()),
  );
  const failed = results.filter((result) => result.verdict === "fail");
  if (failed.length > 0) {
    return { verdict: "held", pullRequest, failed };
  }
  try {
    await command.merge(pullRequest);
  } catch (error) {
    return {
      verdict: "refused",
      pullRequest,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
  return { verdict: "merged", pullRequest };
}
