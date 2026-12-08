import {
  alertEmailHelmArgs,
  alertForwardingHelmArgs,
  applicationImageArgs,
  dashboardSidecarHelmArgs,
  keycloakOperatorProbeHelmArgs,
  prometheusPortalHelmArgs,
  registeredServiceHelmArgs,
  suborgDeliveryArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { backupFactsHelmArgs } from "./backup-facts-values.js";
import { canaryProberHelmArgs } from "./canary-prober-values.js";
import { goldenPathArgs } from "./golden-path-args.js";
import { platformChartArgs } from "./platform-chart-args.js";

export function trailingArgs(
  repository: Repository,
  component: Component,
): string[] {
  return [
    ...goldenPathArgs(repository, component),
    ...platformChartArgs(repository, component),
    ...suborgDeliveryArgs(repository, component.name),
    ...applicationImageArgs(repository, component.name),
    ...alertAndServiceArgs(repository, component),
    ...backupFactsHelmArgs(repository, component),
    ...canaryProberHelmArgs(repository, component),
    ...dashboardSidecarHelmArgs(repository.environment, component.name),
    ...prometheusPortalHelmArgs(repository.environment, component.name),
    ...keycloakOperatorProbeHelmArgs(repository.environment, component.name),
  ];
}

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
      deliveredServiceNames(repository),
    ),
  ];
}

function deliveredServiceNames(repository: Repository): readonly string[] {
  const names = repository.registeredServices ?? [];
  return repository.environment.features?.["undercurrent-delivery"] === true
    ? names
    : names.filter((name) => name !== "undercurrent");
}
