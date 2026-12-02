import type { Environment } from "./types.js";

export type ManagedCluster = NonNullable<Environment["cluster"]>;

export function managedCluster(environment: Environment): ManagedCluster {
  if (environment.cluster === undefined) {
    throw new Error(
      `environment ${environment.name} has no cluster settings; it is a ${environment.provider} overlay, so managed-cluster settings do not apply to it`,
    );
  }
  return environment.cluster;
}
