import {
  alertEmailHelmArgs,
  alertForwardingHelmArgs,
  applicationImageArgs,
  dashboardSidecarHelmArgs,
  keycloakOperatorProbeHelmArgs,
  platformHelmArgs,
  prometheusPortalHelmArgs,
  registeredServiceHelmArgs,
  suborgDeliveryArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { backupFactsHelmArgs } from "./backup-facts-values.js";
import { goldenPathArgs } from "./golden-path-args.js";

// The arguments a component takes last. They live here, not in helm.ts, which is held to its line budget.

/** The arguments a component takes last: its golden-path values, then its alert email and registered Services. */
export function trailingArgs(
  repository: Repository,
  component: Component,
): string[] {
  return [
    ...goldenPathArgs(repository, component),
    ...platformHelmArgs(
      repository.environment,
      component.name,
      process.env,
      repository.suborgs ?? [],
    ),
    ...suborgDeliveryArgs(repository, component.name),
    ...applicationImageArgs(repository, component.name),
    ...alertAndServiceArgs(repository, component),
    ...backupFactsHelmArgs(repository, component),
    ...dashboardSidecarHelmArgs(repository.environment, component.name),
    ...prometheusPortalHelmArgs(repository.environment, component.name),
    ...keycloakOperatorProbeHelmArgs(repository.environment, component.name),
  ];
}

/** The alert email, alert forwarding and registered Service arguments a component takes last. */
function alertAndServiceArgs(
  repository: Repository,
  component: Component,
): string[] {
  return [
    ...alertEmailHelmArgs(repository.environment, component.name),
    ...alertForwardingHelmArgs(repository.environment, component.name),
    ...registeredServiceHelmArgs(
      repository.environment,
      component.name,
      repository.registeredServices ?? [],
    ),
  ];
}
