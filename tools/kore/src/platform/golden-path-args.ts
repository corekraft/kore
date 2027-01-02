import {
  appImageGhcrPullFlag,
  goldenPathDatabasesFlag,
  type Component,
  type GoldenPathDeliveryValues,
  type Repository,
} from "../config/index.js";
import type { GoldenPathDeliveryValuesWithMigrations } from "./golden-path-delivery-app-migrations.js";
import { sharedVersionArgs } from "./shared-version-args.js";

const goldenPathSessionClaimPruneGuardFlag =
  "golden-path-session-claim-prune-guard";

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
    ...revisionArgs(golden),
    ...sharedVersionArgs(golden.environment, { ...repository.environment }),
    "--set-string",
    `environment=${golden.environment}`,
    "--set-json",
    `templateImages=${JSON.stringify(golden.templateImages)}`,
    "--set-string",
    `ingress.platformDomain=${golden.ingress.platformDomain}`,
    "--set-string",
    `ingress.gatewayClassName=${golden.ingress.gatewayClassName}`,
    ...recordOrganizationHostArgs(repository, golden),
    ...(golden.sharedGateway ? ["--set", "sharedGateway=true"] : []),
    ...(golden.autoscaling ? ["--set", "autoscaling=true"] : []),
    ...(golden.templateAdmission ? ["--set", "templateAdmission=true"] : []),
    ...(golden.serviceRecords ? ["--set", "serviceRecords=true"] : []),
    ...(golden.suborgTenancy ? ["--set", "suborgTenancy=true"] : []),
    ...environmentRecordsArgs(golden),
    ...(golden.signin
      ? ["--set-string", `signin.issuerUri=${golden.signin.issuerUri}`]
      : []),
    ...(golden.safetyDefaults ? ["--set", "safetyDefaults=true"] : []),
    ...(golden.imageDigestEnv ? ["--set", "imageDigestEnv=true"] : []),
    ...appDeliveryArgs(repository, golden),
    ...registryAddressArgs(golden),
    ...(golden.serviceIdentity ? ["--set", "serviceIdentity=true"] : []),
    ...bffArgs(golden),
    ...(golden.serviceDatabases ? ["--set", "serviceDatabases=true"] : []),
    ...(golden.migrationHook ? ["--set", "migrationHook=true"] : []),
    ...(golden.dynamicDdlCredential
      ? ["--set", "dynamicDdlCredential=true"]
      : []),
    ...holdBackArgs(golden),
    ...appImagesArgs(golden),
    ...appMigrationsArgs(repository, golden),
    ...excludedServicesArgs(golden),
    ...heldServicesArgs(golden),
    ...claimedNamesArgs(golden),
    ...listenerArgs(golden),
    ...(golden.goldenPathExternalFrontend
      ? ["--set", "goldenPathExternalFrontend=true"]
      : []),
    ...(golden.goldenPathIngressLimit
      ? ["--set", "goldenPathIngressLimit=true"]
      : []),
    ...componentDeclarationsArgs(golden),
    ...sessionClaimPruneGuardArgs(repository, golden),
    ...serviceEnvSecretsArgs(repository, golden),
    ...databaseOperatorArgs(golden),
    ...meshProbeArgs(golden),
  ];
}

function holdBackArgs(golden: GoldenPathDeliveryValues): string[] {
  return [
    ...(golden.undercurrentDelivery
      ? ["--set", "undercurrentDelivery=true"]
      : []),
    ...(golden.flagServiceDelivery
      ? ["--set", "flagServiceDelivery=true"]
      : []),
  ];
}

function databaseOperatorArgs(golden: GoldenPathDeliveryValues): string[] {
  const operator = golden.ingress.databaseOperator;
  return operator === undefined
    ? []
    : [
        "--set-string",
        `ingress.databaseOperator.namespace=${operator.namespace}`,
        "--set-string",
        `ingress.databaseOperator.podLabel=${operator.podLabel}`,
      ];
}

function meshProbeArgs(golden: GoldenPathDeliveryValues): string[] {
  const probe = golden.ingress.meshProbeCIDR;
  return probe === undefined
    ? []
    : ["--set-string", `ingress.meshProbeCIDR=${probe}`];
}

type ServiceEnvSecretsValues = GoldenPathDeliveryValues & {
  goldenPathServiceEnvSecrets?: boolean;
};

function serviceEnvSecretsArgs(
  repository: Repository,
  golden: ServiceEnvSecretsValues,
): string[] {
  return repository.environment.features?.[
    "golden-path-service-env-secrets"
  ] === true && golden.goldenPathServiceEnvSecrets === true
    ? ["--set", "goldenPathServiceEnvSecrets=true"]
    : [];
}

function sessionClaimPruneGuardArgs(
  repository: Repository,
  golden: GoldenPathDeliveryValues,
): string[] {
  return repository.environment.features?.[
    goldenPathSessionClaimPruneGuardFlag
  ] === true && golden.goldenPathSessionClaimPruneGuard === true
    ? ["--set", "goldenPathSessionClaimPruneGuard=true"]
    : [];
}

function revisionArgs(golden: GoldenPathDeliveryValues): string[] {
  return ["--set-string", `revision=${revisionOf(golden)}`];
}

function revisionOf(golden: GoldenPathDeliveryValues): string {
  if (golden.followProof !== undefined) {
    return `proof/${golden.followProof}`;
  }
  return golden.followMain === true ? "main" : golden.revision;
}

function recordOrganizationHostArgs(
  repository: Repository,
  golden: GoldenPathDeliveryValues,
): string[] {
  if (
    repository.environment.features?.["app-host-platform-organization"] !== true
  ) {
    return [];
  }
  const { recordOrganizationHost, platformOrganization } = golden.ingress;
  return [
    ...(recordOrganizationHost === undefined
      ? []
      : ["--set", `ingress.recordOrganizationHost=${recordOrganizationHost}`]),
    ...(platformOrganization === undefined
      ? []
      : [
          "--set-string",
          `ingress.platformOrganization=${platformOrganization}`,
        ]),
  ];
}

function bffArgs(golden: GoldenPathDeliveryValues): string[] {
  return [
    ...(golden.bffSharedSession ? ["--set", "bffSharedSession=true"] : []),
    ...(golden.bffNoTokens ? ["--set", "bffNoTokens=true"] : []),
  ];
}

function claimedNamesArgs(golden: GoldenPathDeliveryValues): string[] {
  return Object.keys(golden.claimedNames ?? {}).length > 0
    ? ["--set-json", `claimedNames=${JSON.stringify(golden.claimedNames)}`]
    : [];
}

function appDeliveryArgs(
  repository: Repository,
  golden: GoldenPathDeliveryValues,
): string[] {
  const ghcrPull =
    repository.environment.features?.[appImageGhcrPullFlag] === true &&
    golden.appImageGhcrPull === true;
  return [
    ...(golden.appDelivery ? ["--set", "appDelivery=true"] : []),
    ...(ghcrPull ? ["--set", "appImageGhcrPull=true"] : []),
  ];
}

function registryAddressArgs(golden: GoldenPathDeliveryValues): string[] {
  return golden.registryAddress === undefined
    ? []
    : ["--set-string", `registryAddress=${golden.registryAddress}`];
}

function componentDeclarationsArgs(golden: GoldenPathDeliveryValues): string[] {
  return golden.componentDeclarations === true
    ? ["--set", "componentDeclarations=true"]
    : [];
}

function appImagesArgs(golden: GoldenPathDeliveryValues): string[] {
  return Object.keys(golden.appImages ?? {}).length > 0
    ? ["--set-json", `appImages=${JSON.stringify(golden.appImages)}`]
    : [];
}

function appMigrationsArgs(
  repository: Repository,
  golden: GoldenPathDeliveryValuesWithMigrations,
): string[] {
  if (repository.environment.features?.[goldenPathDatabasesFlag] !== true) {
    return [];
  }
  return golden.appMigrations === undefined
    ? []
    : ["--set-json", `appMigrations=${JSON.stringify(golden.appMigrations)}`];
}

function excludedServicesArgs(
  golden: GoldenPathDeliveryValuesWithMigrations,
): string[] {
  return golden.excludedServices === undefined
    ? []
    : [
        "--set-json",
        `excludedServices=${JSON.stringify(golden.excludedServices)}`,
      ];
}

function heldServicesArgs(golden: GoldenPathDeliveryValues): string[] {
  return golden.heldServices === undefined
    ? []
    : ["--set-json", `heldServices=${JSON.stringify(golden.heldServices)}`];
}

function environmentRecordsArgs(golden: GoldenPathDeliveryValues): string[] {
  if (golden.environmentRecordsPath === undefined) {
    return [];
  }
  if (golden.environment === "prod") {
    throw new Error(
      "environmentRecordsPath is refused for prod: prod reads only infra/services. Remove environmentRecordsPath from the golden-path values, or render local or nonprod.",
    );
  }
  return [
    "--set-string",
    `environmentRecordsPath=${golden.environmentRecordsPath}`,
  ];
}

function listenerArgs(golden: GoldenPathDeliveryValues): string[] {
  const { internalDomain, internalGateway, externalGateway } = golden.ingress;
  if (
    golden.serviceListenerSets !== true ||
    internalDomain === undefined ||
    internalGateway === undefined
  ) {
    return [];
  }
  return [
    "--set",
    "serviceListenerSets=true",
    "--set-string",
    `ingress.internalDomain=${internalDomain}`,
    "--set-string",
    `ingress.internalGateway.name=${internalGateway.name}`,
    "--set-string",
    `ingress.internalGateway.namespace=${internalGateway.namespace}`,
    ...(externalGateway === undefined
      ? []
      : [
          "--set-string",
          `ingress.externalGateway.name=${externalGateway.name}`,
          "--set-string",
          `ingress.externalGateway.namespace=${externalGateway.namespace}`,
          ...(externalGateway.issuer === undefined
            ? []
            : [
                "--set-string",
                `ingress.externalGateway.issuer=${externalGateway.issuer}`,
              ]),
        ]),
  ];
}
