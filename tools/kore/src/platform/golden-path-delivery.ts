import { readFile } from "node:fs/promises";
import {
  appDeliveryFlag,
  autoscalingFlag,
  committedEnvironment,
  gatewayClassName,
  helmInstalledComponents,
  internalDomain,
  internalGateway,
  keycloakHostname,
  organizationServiceApisFlag,
  platformArgocdDeliveryFlag,
  platformPlan,
  platformPortalFlag,
  registryPlan,
  suborgDeliveryProjectFlag,
  type GoldenPathPreviewValues,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  appImageGhcrPullValues,
  appImageValues,
  composeAppImageLock,
} from "./golden-path-delivery-app-references.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
import {
  derivedValues,
  followRevisionValues,
  migrationHookValues,
  recordOrganizationHostValues,
} from "./golden-path-delivery-derived.js";
import { undercurrentDeliveryValues } from "./golden-path-delivery-undercurrent.js";
import { git, koreRepositoryURL } from "./kore-repository.js";

export const goldenPathDeliveryRelease = "kore-golden-path-delivery";
const images = ["static-frontend", "kotlin-bff"] as const;
const digestPattern = /^sha256:[0-9a-f]{64}$/;
const prefix = "template image lock:";

type Entry = { image?: unknown; digest?: unknown };

function templateImages(lock: unknown) {
  const entries = (lock as { entries?: Record<string, Entry> } | null)?.entries;
  const errors: string[] = [];
  const result: Record<string, { image: string; digest: string }> = {};
  for (const name of images) {
    const entry = entries?.[name];
    if (typeof entry?.image !== "string" || entry.image === "") {
      errors.push(
        `${prefix} ${name} needs an image; pass the template-images.lock.json of the release that published it`,
      );
    } else if (
      typeof entry.digest !== "string" ||
      !digestPattern.test(entry.digest)
    ) {
      errors.push(
        `${prefix} ${name} digest must be sha256:<64 hex>, never a tag; republish the release`,
      );
    } else {
      result[name] = { image: entry.image, digest: entry.digest };
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  return result;
}

async function lockedTemplateImages(
  repository: Repository,
  lockPath: string | undefined,
) {
  if (lockPath === undefined) {
    throw new Error(
      `--platform-template-lock <file> is required while platform-argocd-delivery is on in ${repository.environment.name}; pass the template-images.lock.json attached to the release`,
    );
  }
  let lock: unknown;
  try {
    lock = JSON.parse(await readFile(lockPath, "utf8"));
  } catch (error) {
    throw new Error(
      `--platform-template-lock ${lockPath} must be the template-images.lock.json of a release: ${String(error)}`,
    );
  }
  return templateImages(lock);
}

function previewValues(
  repository: Repository,
  preview: GoldenPathPreviewValues | undefined,
): { preview?: GoldenPathPreviewValues } {
  if (preview === undefined) {
    return {};
  }
  for (const [name, component] of Object.entries(preview.components)) {
    if (!digestPattern.test(component.digest)) {
      throw new Error(
        `preview ${name} digest must be sha256:<64 hex>, never a tag; name the candidate's signed digest`,
      );
    }
  }
  return repository.environment.features?.["app-delivery"] === true
    ? { preview }
    : {};
}

function appDeliveryValues(repository: Repository): {
  appDelivery?: true;
  registryAddress?: string;
} {
  const { environment } = repository;
  return environment.features?.[appDeliveryFlag] === true
    ? { appDelivery: true, registryAddress: registryPlan(environment).address }
    : {};
}

function safetyDefaultsValues(repository: Repository): {
  safetyDefaults?: true;
} {
  return repository.environment.features?.["golden-path-safety-defaults"] ===
    true
    ? { safetyDefaults: true }
    : {};
}

function imageDigestEnvValues(repository: Repository): {
  imageDigestEnv?: true;
} {
  return repository.environment.features?.["golden-path-image-digest-env"] ===
    true
    ? { imageDigestEnv: true }
    : {};
}

function serviceIdentityValues(repository: Repository): {
  serviceIdentity?: true;
} {
  return repository.environment.features?.["golden-path-service-identity"] ===
    true
    ? { serviceIdentity: true }
    : {};
}

function bffSharedSessionValues(repository: Repository): {
  bffSharedSession?: true;
} {
  return repository.environment.features?.["golden-path-bff-shared-session"] ===
    true
    ? { bffSharedSession: true }
    : {};
}

function sessionClaimPruneGuardValues(repository: Repository): {
  goldenPathSessionClaimPruneGuard?: true;
} {
  return repository.environment.features?.[
    "golden-path-session-claim-prune-guard"
  ] === true
    ? { goldenPathSessionClaimPruneGuard: true }
    : {};
}

function bffNoTokensValues(repository: Repository): {
  bffNoTokens?: true;
} {
  return repository.environment.features?.["golden-path-bff-no-tokens"] === true
    ? { bffNoTokens: true }
    : {};
}

function dynamicDdlCredentialValues(repository: Repository): {
  dynamicDdlCredential?: true;
} {
  return repository.environment.features?.["dynamic-ddl-credential"] === true
    ? { dynamicDdlCredential: true }
    : {};
}

function suborgTenancyValues(repository: Repository): { suborgTenancy?: true } {
  const { name, features } = repository.environment;
  if (features?.["suborg-tenancy"] !== true) {
    return {};
  }
  if (features[suborgDeliveryProjectFlag] !== true) {
    throw new Error(
      `suborg-tenancy is on in ${name} but ${suborgDeliveryProjectFlag} is off, so no suborg has the Argo CD project that its workloads use; turn ${suborgDeliveryProjectFlag} on in the ${name} overlay, or turn suborg-tenancy off`,
    );
  }
  return { suborgTenancy: true };
}

function serviceListenerSetsValues(repository: Repository): {
  serviceListenerSets?: true;
} {
  return repository.environment.features?.["service-listener-sets"] === true
    ? { serviceListenerSets: true }
    : {};
}

function listenerIngressValues(repository: Repository) {
  const { environment } = repository;
  if (environment.features?.["service-listener-sets"] !== true) {
    return {};
  }
  const external = environment.gateways?.external;
  return {
    internalDomain: internalDomain(environment),
    internalGateway: gatewayName(internalGateway(environment)),
    ...(external === undefined
      ? {}
      : {
          externalGateway: {
            ...gatewayName(external),
            issuer: external.issuer,
          },
        }),
  };
}

function ingressValues(repository: Repository) {
  return {
    platformDomain: platformPlan(repository.environment).domain,
    gatewayClassName: gatewayClassName(repository.environment),
    ...recordOrganizationHostValues(repository.environment),
    ...listenerIngressValues(repository),
  };
}

function gatewayName(gateway: { name: string; namespace: string }) {
  return { name: gateway.name, namespace: gateway.namespace };
}

function workloadFlagValues(repository: Repository) {
  return {
    ...safetyDefaultsValues(repository),
    ...imageDigestEnvValues(repository),
    ...serviceIdentityValues(repository),
    ...bffSharedSessionValues(repository),
    ...sessionClaimPruneGuardValues(repository),
    ...bffNoTokensValues(repository),
    ...(repository.environment.features?.["golden-path-external-frontend"] ===
    true
      ? { goldenPathExternalFrontend: true }
      : {}),
    ...(repository.environment.features?.["golden-path-follow-main"] === true
      ? { followMain: true }
      : {}),
  };
}

export async function composeGoldenPathDelivery(
  repository: Repository,
  runner: Runner,
  lockPath: string | undefined,
  preview?: GoldenPathPreviewValues,
): Promise<Repository> {
  if (
    !helmInstalledComponents(repository, false).some(
      (component) => component.name === goldenPathDeliveryRelease,
    )
  ) {
    return repository;
  }
  const templates = await lockedTemplateImages(repository, lockPath);
  const appImageLock = await composeAppImageLock(repository);
  const locked = await withLockedApplicationImages(repository, appImageLock);
  const previewRequest = previewValues(repository, preview);
  const repoURL = await koreRepositoryURL(
    repository,
    runner,
    "the golden-path ApplicationSet needs",
  );
  const revision = await git(repository, runner, ["rev-parse", "HEAD"]);
  const composed = {
    ...locked,
    goldenPathDelivery: {
      repoURL,
      revision,
      environment: committedEnvironment(repository.environment),
      templateImages: templates,
      ...appImageValues(appImageLock),
      ingress: ingressValues(repository),
      ...serviceListenerSetsValues(repository),
      sharedGateway:
        repository.environment.features?.["platform-shared-gateway"] === true,
      templateAdmission:
        repository.environment.features?.["golden-path-template-admission"] ===
        true,
      autoscaling: repository.environment.features?.[autoscalingFlag] === true,
      ...workloadFlagValues(repository),
      ...followRevisionValues(repository),
      ...migrationHookValues(repository),
      ...dynamicDdlCredentialValues(repository),
      ...(await undercurrentDeliveryValues(repository)),
      ...appDeliveryValues(repository),
      ...appImageGhcrPullValues(repository),
      ...suborgTenancyValues(repository),
      ...previewRequest,
      serviceRecords:
        repository.environment.features?.[platformPortalFlag] === true &&
        repository.environment.features?.[organizationServiceApisFlag] ===
          true &&
        repository.environment.features?.[platformArgocdDeliveryFlag] === true,
      ...(repository.environment.features?.["golden-path-signin"] === true
        ? {
            signin: {
              issuerUri: `https://${keycloakHostname(repository.environment)}/realms/platform`,
            },
          }
        : {}),
    },
  };
  const derived = await derivedValues(composed, runner, revision, templates);
  return {
    ...composed,
    goldenPathDelivery: { ...composed.goldenPathDelivery, ...derived },
  };
}
