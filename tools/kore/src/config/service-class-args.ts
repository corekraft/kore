import {
  featureEnabled,
  postgresqlServiceClassInstancesFlag,
} from "./features.js";
import type { Environment } from "./types.js";

export function serviceClassArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    component !== "kore-postgresql-api" ||
    !featureEnabled(environment, postgresqlServiceClassInstancesFlag)
  ) {
    return [];
  }
  return ["--set", "serviceClassInstances=true"];
}
