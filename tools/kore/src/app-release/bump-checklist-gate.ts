import { featureEnabled, type Environment } from "../config/index.js";

export const bumpChecklistFlag = "app-delivery-bump-checklist";

export interface BumpGateRefusal {
  verdict: "refused";
  message: string;
}

export function checklistItemsOn(
  environment: Pick<Environment, "features">,
): boolean {
  return featureEnabled(environment, "app-delivery-bump-checklist");
}

export function gateBumpChecklist(
  environment: Pick<Environment, "features">,
): BumpGateRefusal | undefined {
  if (!featureEnabled(environment, bumpChecklistFlag)) {
    return undefined;
  }
  return checklistNotBuilt();
}

function checklistNotBuilt(): BumpGateRefusal {
  return {
    verdict: "refused",
    message:
      "the bump checklist is not built yet, so no bump can merge while app-delivery-bump-checklist is on; turn the flag off in this environment until the checklist is built",
  };
}
