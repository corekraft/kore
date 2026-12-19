import { featureEnabled, type Environment } from "../config/index.js";
import type { ItemResult } from "./bump-checklist-result.js";

export async function runChecklistItem(
  environment: Pick<Environment, "features">,
  check: () => ItemResult | Promise<ItemResult>,
): Promise<ItemResult | undefined> {
  if (!featureEnabled(environment, "app-delivery-bump-checklist")) {
    return undefined;
  }
  return check();
}
