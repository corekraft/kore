import {
  featureEnabled,
  postgresqlServiceClassInstancesFlag,
} from "./features.js";
import type { Environment } from "./types.js";

// ADR: 0154

/**
 * With postgresql-service-class-instances on, the value the PostgreSQL composition
 * takes to derive its instances and sizing from the claim's serviceClass (ADR 0154).
 * Only the API chart takes it; off, none is passed, so the composition renders the
 * one-instance Cluster it rendered before.
 */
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
