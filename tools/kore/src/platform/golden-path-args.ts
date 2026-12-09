import type { Component, Repository } from "../config/index.js";

export function goldenPathArgs(
  repository: Repository,
  component: Component,
): string[] {
  const golden = repository.goldenPathDelivery;
  if (component.name !== "kore-golden-path-delivery" || !golden) {
    return [];
  }
  return [
    "--set-string",
    `repoURL=${golden.repoURL}`,
    "--set-string",
    `revision=${golden.revision}`,
    "--set-string",
    `environment=${golden.environment}`,
    "--set-json",
    `templateImages=${JSON.stringify(golden.templateImages)}`,
    "--set-string",
    `ingress.platformDomain=${golden.ingress.platformDomain}`,
    "--set-string",
    `ingress.gatewayClassName=${golden.ingress.gatewayClassName}`,
    ...(golden.sharedGateway ? ["--set", "sharedGateway=true"] : []),
    ...(golden.autoscaling ? ["--set", "autoscaling=true"] : []),
    ...(golden.templateAdmission ? ["--set", "templateAdmission=true"] : []),
    ...(golden.serviceRecords ? ["--set", "serviceRecords=true"] : []),
    ...(golden.suborgTenancy ? ["--set", "suborgTenancy=true"] : []),
    ...(golden.signin
      ? ["--set-string", `signin.issuerUri=${golden.signin.issuerUri}`]
      : []),
    ...(golden.safetyDefaults ? ["--set", "safetyDefaults=true"] : []),
    ...(golden.imageDigestEnv ? ["--set", "imageDigestEnv=true"] : []),
    ...(golden.appDelivery ? ["--set", "appDelivery=true"] : []),
    ...(golden.serviceIdentity ? ["--set", "serviceIdentity=true"] : []),
    ...(golden.bffSharedSession ? ["--set", "bffSharedSession=true"] : []),
    ...(golden.serviceDatabases ? ["--set", "serviceDatabases=true"] : []),
    ...(golden.migrationHook ? ["--set", "migrationHook=true"] : []),
    ...(golden.undercurrentDelivery
      ? ["--set", "undercurrentDelivery=true"]
      : []),
  ];
}
