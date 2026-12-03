import { featureEnabled, suborgDeliveryProjectFlag } from "../config/index.js";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { koreRepositoryURL } from "./kore-repository.js";

export async function composeSuborgDelivery(
  repository: Repository,
  runner: Runner,
): Promise<Repository> {
  if (!featureEnabled(repository.environment, suborgDeliveryProjectFlag)) {
    return repository;
  }
  return {
    ...repository,
    suborgDelivery: {
      repoURL: await koreRepositoryURL(
        repository,
        runner,
        "the suborg AppProjects need",
      ),
    },
  };
}
