import {
  alertEmailHelmArgs,
  alertForwardingHelmArgs,
  applicationImageArgs,
  backupAlertDataSourceHelmArgs,
  dashboardSidecarHelmArgs,
  featureEnabled,
  keycloakOperatorProbeHelmArgs,
  prometheusPortalHelmArgs,
  probeAlertHelmArgs,
  probeTargetHelmArgs,
  registeredServiceHelmArgs,
  suborgDeliveryArgs,
  type Component,
  type Repository,
  type ServiceRecord,
} from "../config/index.js";
import { backupFactsHelmArgs } from "./backup-facts-values.js";
import { canaryProberHelmArgs } from "./canary-prober-values.js";
import { goldenPathArgs } from "./golden-path-args.js";
import { appliesTo } from "./golden-path-delivery-app-migrations.js";
import { platformChartArgs } from "./platform-chart-args.js";
import { sandboxEgressHelmArgs } from "./sandbox-egress-values.js";

const appEnvRecordFilterFlag = "app-env-record-filter";
const observabilityRecordFilterFlag = "observability-record-filter";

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
    ...sandboxEgressHelmArgs(repository, component.name),
    ...dashboardSidecarHelmArgs(repository.environment, component.name),
    ...backupAlertDataSourceHelmArgs(repository.environment, component.name),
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
      deliveredServiceRecords(repository).map(({ name }) => name),
    ),
    ...probeTargetHelmArgs(
      repository.environment,
      component.name,
      deliveredServiceRecords(repository),
    ),
    ...probeAlertHelmArgs(
      repository.environment,
      component.name,
      deliveredServiceRecords(repository),
    ),
  ];
}

function deliveredServiceRecords(repository: Repository): ServiceRecord[] {
  const records = repository.serviceRecords ?? [];
  const delivered = (
    repository.environment.features?.["undercurrent-delivery"] === true
      ? [...records]
      : records.filter(({ name }) => name !== "undercurrent")
  ).filter(
    ({ name }) =>
      name !== "lanes" ||
      repository.environment.features?.["lanes-delivery"] === true,
  );
  const recordFilterOn =
    featureEnabled(repository.environment, appEnvRecordFilterFlag) &&
    featureEnabled(repository.environment, observabilityRecordFilterFlag);
  if (!recordFilterOn) {
    return delivered;
  }
  return delivered.filter(({ environments }) =>
    appliesTo({ environments }, repository.environment.name),
  );
}
