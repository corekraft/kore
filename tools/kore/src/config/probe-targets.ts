import { featureEnabled } from "./features.js";
import { platformPlan } from "./platform-domain.js";
import type { ServiceRecord } from "./service-registrations.js";
import type { Environment } from "./types.js";

export const serviceProbesComponent = "kore-service-probes";
export const serviceProbesFlag = "service-probes";

export interface ProbeTarget {
  service: string;
  host: string;
}

export function probeTargets(
  records: readonly ServiceRecord[],
  domain: string,
): ProbeTarget[] {
  return records.map(({ name, organization }) => ({
    service: name,
    host: `${name}.${organization}.${domain}`,
  }));
}

export function probeTargetHelmArgs(
  environment: Environment,
  component: string,
  records: readonly ServiceRecord[],
): string[] {
  if (
    component !== serviceProbesComponent ||
    !featureEnabled(environment, serviceProbesFlag)
  ) {
    return [];
  }
  const { domain } = platformPlan(environment, process.env);
  return [
    "--set-json",
    `targets=${JSON.stringify(probeTargets(records, domain))}`,
  ];
}
