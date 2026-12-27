import { internalGateway } from "./gateways.js";
import {
  featureEnabled,
  platformDnsOn,
  suborgIdentityRuleFlag,
  suborgNetworkPolicyFlag,
  suborgTenancyFlag,
} from "./features.js";
import type { Environment } from "./types.js";

export const localCaConfigMap = "kore-local-ca";

export function clusterResolutionArgs(
  environment: Environment,
  component: string,
): string[] {
  if (!platformDnsOn(environment)) {
    return [];
  }
  if (
    component === "kore-platform-backstage" ||
    component === "kore-canary-prober"
  ) {
    return ["--set-string", `localCa.configMap=${localCaConfigMap}`];
  }
  if (component === "kore-platform-dns") {
    const { name, namespace } = internalGateway(environment);
    return [
      "--set-string",
      `gateway.name=${name}`,
      "--set-string",
      `gateway.namespace=${namespace}`,
    ];
  }
  return [];
}

export function suborgNetworkArgs(
  environment: Environment,
  component: string,
): string[] {
  const serviceCidr = suborgServiceCidr(environment);
  const on = component === "kore-platform-apis" && suborgNetworkOn(environment);
  if (!on) {
    return [];
  }
  const serviceArgs =
    serviceCidr === undefined
      ? []
      : ["--set-string", `suborgNetwork.serviceCidr=${serviceCidr}`];
  return [...serviceArgs, ...identityRangeArgs(environment)];
}

export function suborgIdentityRangeErrors(environment: Environment): string[] {
  if (
    !featureEnabled(environment, suborgIdentityRuleFlag) ||
    unenrolledCallers(environment).length > 0
  ) {
    return [];
  }
  if (environment.provider === "k3d") {
    return [
      `flag suborg-identity-rule is on in the ${environment.name} overlay, but a k3d overlay cannot record unenrolledCallers yet; turn suborg-identity-rule off in the ${environment.name} overlay`,
    ];
  }
  return [
    `flag suborg-identity-rule is on in the ${environment.name} overlay but it records no cluster.unenrolledCallers, the address ranges of the callers with no mesh identity (the gateway on vps and managed-example, and Prometheus); set cluster.unenrolledCallers in the ${environment.name} overlay, or turn suborg-identity-rule off`,
  ];
}

function identityRangeArgs(environment: Environment): string[] {
  if (!featureEnabled(environment, suborgIdentityRuleFlag)) {
    return [];
  }
  return unenrolledCallers(environment).flatMap((range, index) => [
    "--set-string",
    `suborgNetwork.unenrolledCallers[${index}]=${range}`,
  ]);
}

function unenrolledCallers(environment: Environment): string[] {
  const cluster = environment.cluster as
    { unenrolledCallers?: string[] } | undefined;
  return cluster?.unenrolledCallers ?? [];
}

export function suborgServiceRangeErrors(environment: Environment): string[] {
  if (
    !suborgNetworkOn(environment) ||
    suborgServiceCidr(environment) !== undefined
  ) {
    return [];
  }
  const field =
    environment.provider === "k3d" ? "k3d.serviceCidr" : "cluster.serviceCidr";
  return [
    `flags suborg-tenancy and suborg-network-policy are on in the ${environment.name} overlay but it records no ${field}, the cluster's service range; set ${field} in the ${environment.name} overlay, or turn suborg-network-policy off (ADR 0165)`,
  ];
}

function suborgNetworkOn(environment: Environment): boolean {
  return (
    featureEnabled(environment, suborgTenancyFlag) &&
    featureEnabled(environment, suborgNetworkPolicyFlag)
  );
}

function suborgServiceCidr(environment: Environment): string | undefined {
  const cluster =
    environment.provider === "k3d" ? environment.k3d : environment.cluster;
  return cluster?.serviceCidr;
}
