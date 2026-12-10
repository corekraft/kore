import { externalGatewaySuborgRoutesFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

const admissionPolicyIssue =
  "Admission policy: limit port 80 of the external gateway to the redirect and solver routes (https://github.com/corekraft/kore/issues/4662)";

export function externalGatewaySuborgRoutesErrors(
  environment: Environment,
): string[] {
  if (!featureEnabled(environment, externalGatewaySuborgRoutesFlag)) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${externalGatewaySuborgRoutesFlag}, which lets port 80 admit any HTTPRoute from a labelled namespace until the admission policy enforces; turn ${externalGatewaySuborgRoutesFlag} off in the ${environment.name} overlay. ${admissionPolicyIssue} removes this refusal when it enforces`,
  ];
}
