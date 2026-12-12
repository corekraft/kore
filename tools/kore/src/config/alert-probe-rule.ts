import { featureEnabled } from "./features.js";
import type { ServiceRecord } from "./service-registrations.js";
import type { Environment } from "./types.js";

export const serviceObservabilityComponent = "kore-service-observability";
const serviceProbesFlag = "service-probes";

export function probeAlertHelmArgs(
  environment: Environment,
  component: string,
  records: readonly ServiceRecord[],
): string[] {
  if (
    component !== serviceObservabilityComponent ||
    !featureEnabled(environment, serviceProbesFlag)
  ) {
    return [];
  }
  const names = records.map(({ name }) => name);
  return ["--set-json", `probeRuleServices=${JSON.stringify(names)}`];
}
