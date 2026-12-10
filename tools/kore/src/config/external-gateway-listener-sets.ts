import {
  externalGatewayFlag,
  featureEnabled,
  serviceListenerSetsFlag,
} from "./features.js";
import type { Environment } from "./types.js";

const admissionPolicyIssue =
  "Admission policy: limit port 80 of the external gateway to the redirect and solver routes (https://github.com/corekraft/kore/issues/4662)";

export function externalGatewayListenerSetsErrors(
  environment: Environment,
): string[] {
  if (
    !featureEnabled(environment, externalGatewayFlag) ||
    !featureEnabled(environment, serviceListenerSetsFlag)
  ) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${externalGatewayFlag} and ${serviceListenerSetsFlag} together, which lets port 80 admit any HTTPRoute from a labelled namespace until the admission policy enforces; turn ${externalGatewayFlag} off in the ${environment.name} overlay. ${admissionPolicyIssue} removes this refusal when it enforces`,
  ];
}
