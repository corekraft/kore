import {
  featureEnabled,
  serviceSloFieldFlag,
  type Environment,
  type ServiceRecord,
} from "../config/index.js";

const serviceObservabilityComponent = "kore-service-observability";

export function sloValueHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
  records: readonly ServiceRecord[],
): string[] {
  if (
    component !== serviceObservabilityComponent ||
    !featureEnabled(environment, serviceSloFieldFlag)
  ) {
    return [];
  }
  const slos = Object.fromEntries(
    records.flatMap(({ name, slo }) =>
      slo === undefined ? [] : [[name, slo]],
    ),
  );
  if (Object.keys(slos).length === 0) {
    return [];
  }
  return ["--set-json", `slos=${JSON.stringify(slos)}`];
}
