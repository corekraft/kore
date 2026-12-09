import {
  featureEnabled,
  platformPlan,
  type Component,
  type Repository,
} from "../config/index.js";

const proberComponent = "kore-canary-prober";
const proberFlag = "canary-prober";
const proberImageName = "canary-prober";

function approvedProberImage(repository: Repository): string | undefined {
  return repository.approved.images.find(({ name }) => name === proberImageName)
    ?.image;
}

export function canaryProberHelmArgs(
  repository: Repository,
  component: Component,
): string[] {
  if (component.name !== proberComponent) {
    return [];
  }
  const image = approvedProberImage(repository);
  if (image === undefined) {
    if (!featureEnabled(repository.environment, proberFlag)) {
      return [];
    }
    throw new Error(
      `${proberImageName} has no approved image in infra/catalog/approved-images.yaml: approve its release digest there`,
    );
  }
  const { domain } = platformPlan(repository.environment);
  return [
    "--set-string",
    `image=${image}`,
    "--set-string",
    `baseURL=https://undercurrent.canary.${domain}/`,
  ];
}
