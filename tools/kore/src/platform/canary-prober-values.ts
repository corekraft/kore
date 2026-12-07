import {
  featureEnabled,
  platformPlan,
  type Component,
  type Repository,
} from "../config/index.js";

const proberComponent = "kore-canary-prober";
const proberFlag = "canary-prober";
const proberImageName = "canary-prober";

function approvedProberImage(repository: Repository): string {
  const entry = repository.approved.images.find(
    ({ name }) => name === proberImageName,
  );
  if (entry === undefined) {
    throw new Error(
      `${proberImageName} has no approved image in infra/catalog/approved-images.yaml: approve its release digest there`,
    );
  }
  return entry.image;
}

export function canaryProberHelmArgs(
  repository: Repository,
  component: Component,
): string[] {
  if (
    component.name !== proberComponent ||
    !featureEnabled(repository.environment, proberFlag)
  ) {
    return [];
  }
  const { domain } = platformPlan(repository.environment);
  return [
    "--set-string",
    `image=${approvedProberImage(repository)}`,
    "--set-string",
    `baseURL=https://undercurrent.canary.${domain}/`,
  ];
}
