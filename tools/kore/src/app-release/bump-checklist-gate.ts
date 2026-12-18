import { featureEnabled, type Environment } from "../config/index.js";

export const bumpChecklistFlag = "app-delivery-bump-checklist";

export function checklistItemsOn(
  environment: Pick<Environment, "features">,
): boolean {
  return featureEnabled(environment, "app-delivery-bump-checklist");
}
