import {
  featureEnabled,
  type Environment,
  type ServiceRecord,
} from "../config/index.js";

const serviceObservabilityComponent = "kore-service-observability";
const sloFieldFlag = "service-slo-field";

export function sloValueHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
  records: readonly ServiceRecord[],
): string[] {
  if (
    component !== serviceObservabilityComponent ||
    !featureEnabled(environment, sloFieldFlag)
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
