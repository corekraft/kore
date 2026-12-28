import {
  absolute,
  componentValues,
  componentVersion,
  databaseBackupsDeliveryArgs,
  databaseRoutesDeliveryArgs,
  expandVersions,
  sealedSecretDeliveryArgs,
  featureHelmArgs,
  gatewayClassName,
  noMatchPolicy,
  registryConsumers,
  registryHelmArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { flagFileValues } from "./agent-runtime-flag-file.js";
import { chartArchiveTarget } from "./chart-archive.js";
import { cachedChartTarget, usesChartCache } from "./helm-cache-target.js";
import { featureFreeCharts } from "./feature-free-charts.js";
import { trailingArgs } from "./helm-trailing-args.js";
import { argocdCoreSyncWavesDeliveryArgs } from "./argocd-core-sync-waves-args.js";
import { externalGatewayIssuerDeliveryArgs } from "./external-gateway-issuer-args.js";

export { assertAcmeTokenSecret } from "./acme-dns01-token.js";
export { releaseGatewayClassChange } from "./gateway-class-change.js";
export { applyGoldenPathAppImages } from "./golden-path-delivery-app-images-apply.js";
export { refuseRemovedPrimaryDatabase } from "./golden-path-delivery-database-claims.js";
export { goldenPathDeliveryRelease } from "./golden-path-delivery.js";
export { refuseMovedServiceNamespace } from "./golden-path-delivery-namespace-move.js";

const PATCH_PLUGIN = "kore-patch";

export function helmEnv(
  repository: Repository,
  component: Component,
): NodeJS.ProcessEnv | undefined {
  return component.patches?.length
    ? {
        ...process.env,
        HELM_PLUGINS: absolute(repository, "infra/helm-plugins"),
      }
    : undefined;
}

export function envOption(env: NodeJS.ProcessEnv | undefined): {
  env?: NodeJS.ProcessEnv;
} {
  return env ? { env } : {};
}

function helmTarget(component: Component): string {
  if (component.kind === "local-chart") {
    return component.chart!;
  }
  if (component.repository?.startsWith("oci://")) {
    return component.repository;
  }
  return component.chart!;
}

const gatewayClassKeys: Record<string, string | undefined> = {
  "kore-platform-config": "gateway.className",
  "kore-platform-backstage": "gatewayClassName",
};

function constraintAdmissionArgs(delivery: {
  pvcOwnership?: true;
  signinTestUserGuard?: true;
  signinTestUserFlagsNamespace?: string;
}): string[] {
  return [
    ...(delivery.pvcOwnership === true ? ["--set", "pvcOwnership=true"] : []),
    ...(delivery.signinTestUserGuard === true
      ? ["--set", "signinTestUserGuard=true"]
      : []),
    ...(delivery.signinTestUserFlagsNamespace === undefined
      ? []
      : [
          "--set-string",
          `signinTestUserFlagsNamespace=${delivery.signinTestUserFlagsNamespace}`,
        ]),
  ];
}

function chartDeliveryArgs(
  repository: Repository,
  component: Component,
): string[] {
  const delivery = repository.chartDelivery;
  if (component.name !== "kore-config-delivery" || !delivery) {
    return [];
  }
  return [
    "--set-json",
    `charts=${JSON.stringify(delivery.charts)}`,
    "--set-json",
    `namespaces=${JSON.stringify(delivery.namespaces)}`,
    "--set-string",
    `gatewayClassName=${delivery.gatewayClassName}`,
    "--set-string",
    `platformDomain=${delivery.platformDomain}`,
    "--set-string",
    `platformHostname=${delivery.platformHostname}`,
    ...(delivery.platformMirror === undefined
      ? []
      : ["--set-string", `platformMirror=${delivery.platformMirror}`]),
    ...(delivery.appliedCommit === undefined
      ? []
      : ["--set-string", `appliedCommit=${delivery.appliedCommit}`]),
    ...databaseRoutesDeliveryArgs(delivery),
    ...(delivery.inClusterCa === true ? ["--set", "inClusterCa=true"] : []),
    ...(delivery.backupRequests ? ["--set", "backupRequests=true"] : []),
    ...(delivery.backupWatcher ? ["--set", "backupWatcher=true"] : []),
    ...(delivery.workloadDefaults === true
      ? ["--set", "workloadDefaults=true"]
      : []),
    ...constraintAdmissionArgs(delivery),
    ...(delivery.listenerSetHostnameOwnership === true
      ? ["--set", "listenerSetHostnameOwnership=true"]
      : []),
    ...(delivery.externalGatewayAdmission === true
      ? ["--set", "externalGatewayAdmission=true"]
      : []),
    ...(delivery.syncWindow === true ? ["--set", "syncWindow=true"] : []),
    ...argocdCoreSyncWavesDeliveryArgs(delivery),
    ...(delivery.serviceClassInstances === true
      ? ["--set", "serviceClassInstances=true"]
      : []),
    ...(delivery.databaseRoleSplit === true
      ? ["--set", "databaseRoleSplit=true"]
      : []),
    ...databaseBackupsDeliveryArgs(delivery),
    ...sealedSecretDeliveryArgs(delivery),
    ...externalGatewayIssuerDeliveryArgs(repository, delivery),
    ...(delivery.dynamicDdlCredential === true
      ? ["--set", "dynamicDdlCredential=true"]
      : []),
    ...(delivery.releaseValues === undefined
      ? []
      : [
          "--set-json",
          `releaseValues=${JSON.stringify(delivery.releaseValues)}`,
        ]),
    ...(delivery.releaseOrder === undefined
      ? []
      : [
          "--set-json",
          `releaseOrder=${JSON.stringify(delivery.releaseOrder)}`,
        ]),
  ];
}

function chartSelectionArgs(
  repository: Repository,
  component: Component,
  options?: { chartCache?: string | undefined },
): string[] {
  const args: string[] = [];
  if (
    component.kind === "helm" &&
    component.repository &&
    !component.repository.startsWith("oci://") &&
    !usesChartCache(component, options?.chartCache)
  ) {
    args.push("--repo", component.repository);
  }
  const version = componentVersion(repository, component);
  if (version) {
    args.push("--version", version);
  }
  for (const values of componentValues(repository, component)) {
    args.push("--values", absolute(repository, values));
  }
  for (const values of flagFileValues(repository, component.name)) {
    args.push("--values", values);
  }
  if (registryConsumers.includes(component.name)) {
    args.push(...registryHelmArgs(repository.environment, component.name));
  }
  if (
    component.kind === "local-chart" &&
    !featureFreeCharts.has(component.name)
  ) {
    args.push(...featureHelmArgs(repository.environment));
  }
  const classKey = gatewayClassKeys[component.name];
  if (classKey) {
    args.push(
      "--set-string",
      `${classKey}=${gatewayClassName(repository.environment)}`,
    );
  }
  if (component.patches?.length) {
    args.push(
      "--post-renderer",
      PATCH_PLUGIN,
      "--post-renderer-args",
      JSON.stringify(component.patches),
    );
  }
  if (component.name === "policy-controller") {
    args.push(
      "--set-string",
      `webhook.configData.no-match-policy=${noMatchPolicy(repository)}`,
    );
  }
  args.push(...chartDeliveryArgs(repository, component));
  args.push(...trailingArgs(repository, component));
  return args;
}

export function assertChartDelivery(
  repository: Repository,
  component: Component,
): void {
  if (component.name === "kore-config-delivery" && !repository.chartDelivery) {
    throw new Error(
      "kore-config-delivery needs the chart lock: run `kore platform up --platform-chart-lock <platform-charts.lock.json>`, the release asset published with the charts (`kore local up` takes the same flag)",
    );
  }
}

export function assertGoldenPathDelivery(
  repository: Repository,
  component: Component,
): void {
  if (
    component.name === "kore-golden-path-delivery" &&
    !repository.goldenPathDelivery
  ) {
    throw new Error(
      "kore-golden-path-delivery needs the template lock: run `kore local up --platform-template-lock <template-images.lock.json>`, the release asset published with the template images",
    );
  }
}

export function helmUpgradeArgs(
  repository: Repository,
  component: Component,
): string[] {
  return [
    "upgrade",
    "--install",
    component.name,
    helmTarget(component),
    "--namespace",
    component.namespace,
    "--create-namespace",
    "--kube-context",
    repository.environment.kubeContext,
    component.helm?.wait === false ? "--wait=hookOnly" : "--wait",
    "--timeout",
    component.timeout,
    ...(component.helm?.wait === false ? [] : ["--rollback-on-failure"]),
    ...(component.helm?.forceConflicts ? ["--force-conflicts"] : []),
    ...(component.helm?.takeOwnership ? ["--take-ownership"] : []),
    ...chartSelectionArgs(repository, component),
  ];
}

export function helmTemplateArgs(
  repository: Repository,
  component: Component,
  stdinValues = false,
  options?: { chartCache?: string | undefined },
): string[] {
  return [
    "template",
    component.name,
    chartArchiveTarget(
      repository,
      component,
      componentVersion(repository, component),
    ) ??
      cachedChartTarget(repository, component, options?.chartCache) ??
      helmTarget(component),
    "--namespace",
    component.namespace,
    "--include-crds",
    ...(stdinValues ? ["--values", "-"] : []),
    ...chartSelectionArgs(repository, component, options),
  ];
}

export function withAbsoluteChart(
  repository: Repository,
  component: Component,
  args: string[],
): string[] {
  return args.map((value) =>
    component.kind === "local-chart" && value === component.chart
      ? absolute(repository, value)
      : value,
  );
}

export function manifestSource(
  repository: Repository,
  component: Component,
): string {
  const expanded = expandVersions(
    repository,
    repository.environment.componentSources?.[component.name] ??
      component.source!,
  );
  return /^https?:\/\//.test(expanded)
    ? expanded
    : absolute(repository, expanded);
}
