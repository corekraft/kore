import { platformOwnedClaims } from "./backup-claims.js";
import { externalGateway, internalGateway } from "./gateways.js";
import {
  argocdCoreSyncWavesFlag,
  backupRequestHookFlag,
  databaseBackupsFlag,
  databaseRoleSplitFlag,
  databaseRoutesFlag,
  enabledComponents,
  externalGatewaySuborgRoutesFlag,
  externalGatewayStaticListenerFlag,
  inClusterCaFlag,
  featureEnabled,
  gatewayClassName,
  platformSyncWindowFlag,
  postgresqlServiceClassInstancesFlag,
  pvcOwnershipAdmissionFlag,
  serviceListenerSetsFlag,
  workloadDefaultsAdmissionFlag,
} from "./features.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import { sealedSecretValues } from "./sealed-secret-delivery.js";
import { serviceNamespace } from "./service-namespace.js";
import type { ChartDeliveryValues } from "./chart-delivery-values.js";
import type { Component, Repository } from "./types.js";

export const backupCopyNamespace = "kore-backup";

export const backupFreshnessNamespace = "kore-backup-freshness";

export type { ChartDeliveryValues };

export interface SealedSecrets {
  sealedSecretDelivery?: { repoURL: string; namespaces: string[] };
}

const dynamicDdlCredentialFlag = "dynamic-ddl-credential";
const postgresqlImageMirrorFlag = "postgresql-image-mirror";
const imagePolicy = "kore-image-policy";
const digestPattern = /^sha256:[0-9a-f]{64}$/;
const chartPattern = /^[^@:\s/]+(:[0-9]+)?(\/[^@:\s/]+)+$/;
const prefix = "platform chart lock:";

type Entry = { chart?: unknown; digest?: unknown };

function entriesOf(lock: unknown): Record<string, Entry> | undefined {
  const value = lock as { version?: unknown; entries?: unknown } | null;
  return value !== null &&
    typeof value === "object" &&
    value.version === 1 &&
    value.entries !== null &&
    typeof value.entries === "object"
    ? (value.entries as Record<string, Entry>)
    : undefined;
}

function entryErrors(name: string, entry: Entry | undefined): string[] {
  if (entry === undefined) {
    return [
      `${prefix} no entry for release ${name}; pass the platform-charts.lock.json of the release that published it`,
    ];
  }
  return [
    ...(typeof entry.digest === "string" && digestPattern.test(entry.digest)
      ? []
      : [
          `${prefix} ${name} digest must be sha256:<64 hex>, never a version or tag; republish the release`,
        ]),
    ...(typeof entry.chart === "string" && chartPattern.test(entry.chart)
      ? []
      : [
          `${prefix} ${name} chart must be an OCI path without a scheme, such as <registry>/<path>/${name}; republish the release`,
        ]),
  ];
}

function handedOver(repository: Repository) {
  return enabledComponents(repository).filter((c) => c.owner === "argocd");
}

export function chartDeliveryErrors(
  repository: Repository,
  lock: unknown,
): string[] {
  const components = handedOver(repository);
  if (components.length === 0) {
    return [
      "no catalog release has owner argocd, so kore-config-delivery has nothing to deliver; set owner: argocd on the releases to hand over",
    ];
  }
  const entries = entriesOf(lock);
  if (entries === undefined) {
    return [
      `${prefix} expected {version: 1, entries: {<release>: {chart, digest}}}; pass the platform-charts.lock.json attached to the release`,
    ];
  }
  return [
    ...(imagePolicy in entries
      ? [
          `${prefix} entry ${imagePolicy} must not exist; kore keeps the image policy (ADR 0028), so publish the release without it`,
        ]
      : []),
    ...components.flatMap((c) => entryErrors(c.name, entries[c.name])),
  ];
}

function copyNamespaces(repository: Repository): string[] {
  const services = repository.backupFacts?.services ?? {};
  const claims = Object.entries(services)
    .filter(([, fact]) => (fact.backedUpDatabases ?? []).length > 0)
    .map(([service]) => serviceNamespace(service, repository.environment.name));
  const listed = Object.values(services).flatMap(
    (fact) => fact.backedUpDatabases ?? [],
  );
  const platform =
    repository.backupFacts === undefined
      ? []
      : platformOwnedClaims(repository, listed).map((claim) => claim.namespace);
  return [
    ...new Set([
      backupCopyNamespace,
      backupFreshnessNamespace,
      ...claims,
      ...platform,
    ]),
  ].sort();
}

function platformMirrorValues(
  repository: Repository,
): Pick<ChartDeliveryValues, "platformMirror"> {
  const mirror = repository.environment.platformMirror;
  return featureEnabled(repository.environment, postgresqlImageMirrorFlag) &&
    mirror
    ? { platformMirror: mirror }
    : {};
}

function releaseOrderValues(
  repository: Repository,
  components: readonly Component[],
): Pick<ChartDeliveryValues, "releaseOrder"> {
  return featureEnabled(repository.environment, argocdCoreSyncWavesFlag)
    ? { releaseOrder: components.map(({ name }) => name) }
    : {};
}

function argocdCoreSyncWavesValues(
  repository: Repository,
): Pick<ChartDeliveryValues, "argocdCoreSyncWaves"> {
  return featureEnabled(repository.environment, argocdCoreSyncWavesFlag)
    ? { argocdCoreSyncWaves: true }
    : {};
}

function externalGatewayIssuerValues(
  repository: Repository,
): Pick<ChartDeliveryValues, "externalGatewayIssuer"> {
  const issuer = externalGateway(repository.environment)?.issuer;
  return featureEnabled(
    repository.environment,
    externalGatewayStaticListenerFlag,
  ) && issuer !== undefined
    ? { externalGatewayIssuer: issuer }
    : {};
}

function externalGatewayValues(
  repository: Repository,
): Pick<
  ChartDeliveryValues,
  "externalGatewayAdmission" | "externalGatewayIssuer"
> {
  return {
    ...(featureEnabled(repository.environment, externalGatewaySuborgRoutesFlag)
      ? { externalGatewayAdmission: true as const }
      : {}),
    ...externalGatewayIssuerValues(repository),
  };
}

function releaseEntries(
  components: readonly Component[],
  entries: Record<string, Entry>,
): Pick<ChartDeliveryValues, "charts" | "namespaces"> {
  return {
    charts: Object.fromEntries(
      components.map((c) => [
        c.name,
        {
          chart: entries[c.name]!.chart as string,
          digest: entries[c.name]!.digest as string,
        },
      ]),
    ),
    namespaces: Object.fromEntries(
      components.map((c) => [c.name, c.namespace]),
    ),
  };
}

function backupRequestValues(
  repository: Repository,
): Pick<ChartDeliveryValues, "backupRequests" | "backupWatcher"> {
  const backups = featureEnabled(repository.environment, databaseBackupsFlag);
  return {
    ...(backups ? { backupRequests: true as const } : {}),
    ...(backups && featureEnabled(repository.environment, backupRequestHookFlag)
      ? { backupWatcher: true as const }
      : {}),
  };
}

export function chartDeliveryValues(
  repository: Repository,
  lock: unknown,
): ChartDeliveryValues {
  const errors = chartDeliveryErrors(repository, lock);
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  const entries = entriesOf(lock)!;
  const components = handedOver(repository);
  const { domain, organizationId } = platformPlan(repository.environment);
  return {
    ...(featureEnabled(
      repository.environment,
      postgresqlServiceClassInstancesFlag,
    )
      ? { serviceClassInstances: true as const }
      : {}),
    ...(featureEnabled(repository.environment, databaseRoleSplitFlag)
      ? { databaseRoleSplit: true as const }
      : {}),
    ...(featureEnabled(repository.environment, databaseBackupsFlag)
      ? {
          databaseBackups: true as const,
          backupNamespaces: copyNamespaces(repository),
        }
      : {}),
    ...backupRequestValues(repository),
    ...(featureEnabled(repository.environment, dynamicDdlCredentialFlag)
      ? { dynamicDdlCredential: true as const }
      : {}),
    ...platformMirrorValues(repository),
    ...sealedSecretValues(repository),
    ...releaseOrderValues(repository, components),
    ...argocdCoreSyncWavesValues(repository),
    ...(featureEnabled(repository.environment, inClusterCaFlag)
      ? { inClusterCa: true as const }
      : {}),
    ...(featureEnabled(repository.environment, workloadDefaultsAdmissionFlag)
      ? { workloadDefaults: true as const }
      : {}),
    ...(featureEnabled(repository.environment, pvcOwnershipAdmissionFlag)
      ? { pvcOwnership: true as const }
      : {}),
    ...(featureEnabled(repository.environment, serviceListenerSetsFlag)
      ? { listenerSetHostnameOwnership: true as const }
      : {}),
    ...externalGatewayValues(repository),
    ...(featureEnabled(repository.environment, platformSyncWindowFlag)
      ? { syncWindow: true as const }
      : {}),
    ...(featureEnabled(repository.environment, databaseRoutesFlag)
      ? {
          databaseRoutes: true as const,
          organizationId,
          gatewayName: internalGateway(repository.environment).name,
          gatewayNamespace: internalGateway(repository.environment).namespace,
        }
      : {}),
    ...releaseEntries(components, entries),
    gatewayClassName: gatewayClassName(repository.environment),
    platformDomain: domain,
    platformHostname: platformWildcard(repository.environment),
  };
}

export function databaseRoutesDeliveryArgs(
  delivery: ChartDeliveryValues,
): string[] {
  return delivery.databaseRoutes === true &&
    delivery.organizationId !== undefined &&
    delivery.gatewayName !== undefined &&
    delivery.gatewayNamespace !== undefined
    ? [
        "--set",
        "databaseRoutes=true",
        "--set-string",
        `organizationId=${delivery.organizationId}`,
        "--set-string",
        `gatewayName=${delivery.gatewayName}`,
        "--set-string",
        `gatewayNamespace=${delivery.gatewayNamespace}`,
      ]
    : [];
}

export function databaseBackupsDeliveryArgs(
  delivery: ChartDeliveryValues,
): string[] {
  return delivery.databaseBackups === true &&
    delivery.backupNamespaces !== undefined
    ? [
        "--set",
        "databaseBackups=true",
        "--set-json",
        `backupNamespaces=${JSON.stringify(delivery.backupNamespaces)}`,
      ]
    : [];
}

export function chartRepositoryUrls(values: ChartDeliveryValues): string[] {
  return [
    ...new Set(
      Object.values(values.charts).map(({ chart }) =>
        chart.slice(0, chart.lastIndexOf("/")),
      ),
    ),
  ].sort();
}
