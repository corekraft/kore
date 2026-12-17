import {
  featureEnabled,
  localCaConfigMap,
  platformDnsOn,
  platformPlan,
  recordOrganizationHostFlag,
  type Component,
  type Repository,
} from "../config/index.js";

const proberComponent = "kore-canary-prober";
const proberFlag = "canary-prober";
const proberImageName = "canary-prober";
const proberService = "undercurrent";

function approvedProberImage(repository: Repository): string | undefined {
  return repository.approved.images.find(({ name }) => name === proberImageName)
    ?.image;
}

function pageOrganization(repository: Repository): string {
  if (!featureEnabled(repository.environment, recordOrganizationHostFlag)) {
    return platformPlan(repository.environment).organizationId;
  }
  const record = repository.serviceRecords?.find(
    ({ name }) => name === proberService,
  );
  if (record === undefined) {
    throw new Error(
      `record-organization-host is on, so the canary prober's page address takes its organization from the ${proberService} registration, and no ${proberService} registration is in this environment: add infra/services/${proberService}.yaml with spec.organization, or turn record-organization-host off`,
    );
  }
  return record.organization;
}

interface ProberValues {
  image: string;
  baseURL: string;
  localCa?: { configMap: string };
}

function proberValues(
  repository: Repository,
  component: Component,
): ProberValues | undefined {
  if (component.name !== proberComponent) {
    return undefined;
  }
  const image = approvedProberImage(repository);
  if (image === undefined) {
    if (!featureEnabled(repository.environment, proberFlag)) {
      return undefined;
    }
    throw new Error(
      `${proberImageName} has no approved image in infra/catalog/approved-images.yaml: approve its release digest there`,
    );
  }
  const { domain } = platformPlan(repository.environment);
  const organization = pageOrganization(repository);
  return {
    image,
    baseURL: `https://${proberService}.${organization}.${domain}/`,
    ...(platformDnsOn(repository.environment)
      ? { localCa: { configMap: localCaConfigMap } }
      : {}),
  };
}

export function canaryProberHelmArgs(
  repository: Repository,
  component: Component,
): string[] {
  const values = proberValues(repository, component);
  if (values === undefined) {
    return [];
  }
  return [
    "--set-string",
    `image=${values.image}`,
    "--set-string",
    `baseURL=${values.baseURL}`,
  ];
}

export function canaryProberValueText(
  repository: Repository,
  component: Component,
): string | undefined {
  const values = proberValues(repository, component);
  return values === undefined ? undefined : JSON.stringify(values);
}
