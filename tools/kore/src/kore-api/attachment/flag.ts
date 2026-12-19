import { featureEnabled, type Environment } from "../../config/index.js";

export const attachmentFlag = "kore-api-attachment";

export function attachmentEnabled(
  environment: Pick<Environment, "features">,
): boolean {
  return featureEnabled(environment, attachmentFlag);
}
