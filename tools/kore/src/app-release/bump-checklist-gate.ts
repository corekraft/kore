import { featureEnabled, type Environment } from "../config/index.js";
import {
  checkBump,
  type BumpChecklistReport,
  type BumpFacts,
} from "./bump-checklist.js";

export const bumpChecklistFlag = "app-delivery-bump-checklist";

export function gateBumpChecklist(
  environment: Pick<Environment, "features">,
  facts: BumpFacts,
): BumpChecklistReport | undefined {
  if (!featureEnabled(environment, bumpChecklistFlag)) {
    return undefined;
  }
  return checkBump(facts);
}
