import { featureEnabled } from "./features.js";
import type { Repository } from "./types.js";

const proberFlag = "canary-prober";
const proberImageName = "canary-prober";

export function canaryProberImageErrors({
  environment,
  approved,
}: Repository): string[] {
  const refused =
    featureEnabled(environment, proberFlag) &&
    !approved.images.some(({ name }) => name === proberImageName);
  return refused
    ? [
        `${proberImageName} has no approved image in infra/catalog/approved-images.yaml: approve its release digest there`,
      ]
    : [];
}
