import {
  appDeliveryFlag,
  enabledComponents,
  featureEnabled,
  goldenPathAppImagesFlag,
  releaseOwner,
  type Repository,
} from "../config/index.js";
import {
  applyRegistryPullSecret,
  koreManagesRegistryAuth,
  loadRegistryCredential,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { serviceRecords } from "./golden-path-delivery-database-claims.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import { deliveredNamespace } from "./golden-path-delivery-namespace-move.js";
import { pollUntil, ReadinessTimeout } from "./readiness-poll.js";

async function awaitNamespace(
  repository: Repository,
  runner: Runner,
  namespace: string,
  timeout: string,
): Promise<void> {
  const { kubeContext, name } = repository.environment;
  await pollUntil(timeout, async () => {
    await runner.run(
      "kubectl",
      ["--context", kubeContext, "get", "namespace", namespace],
      { capture: true },
    );
    return undefined;
  }).catch((error: unknown) => {
    if (error instanceof ReadinessTimeout) {
      throw new Error(
        `namespace ${namespace} did not appear in ${kubeContext} within ${timeout}; run kore platform up --env ${name} again`,
      );
    }
    throw error;
  });
}

export async function applyGoldenPathPullSecrets(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const golden = repository.goldenPathDelivery;
  const { name } = repository.environment;
  if (
    golden === undefined ||
    releaseOwner(repository.environment, { owner: "argocd" }) !== "argocd" ||
    !koreManagesRegistryAuth(repository)
  ) {
    return;
  }
  const appDelivery = featureEnabled(repository.environment, appDeliveryFlag);
  if (
    !appDelivery &&
    !featureEnabled(repository.environment, goldenPathAppImagesFlag)
  ) {
    return;
  }
  const locked = new Set(
    (repository.applicationImages ?? []).map(({ service }) => service),
  );
  const { excludedServices = [] } = await excludedServiceValues(
    repository,
    runner,
    golden.revision,
  );
  const namespaces = new Set(
    (await serviceRecords(repository, runner, golden.revision))
      .filter(
        (record) =>
          !excludedServices.includes(record.name) &&
          !(golden.heldServices ?? []).includes(record.name) &&
          (record.name !== "undercurrent" ||
            golden.undercurrentDelivery === true) &&
          (record.name !== "flag-service" ||
            golden.flagServiceDelivery === true) &&
          (appDelivery || locked.has(record.name)),
      )
      .map((record) =>
        deliveredNamespace(
          record,
          golden.environment,
          golden.suborgTenancy === true,
        ),
      ),
  );
  if (namespaces.size === 0) {
    return;
  }
  const timeout = enabledComponents(repository).find(
    (component) => component.name === "kore-golden-path-delivery",
  )?.timeout;
  if (timeout === undefined) {
    throw new Error(
      `kore-golden-path-delivery is not enabled in ${name}, so kore has no wait time for its namespaces; enable its featureFlag in the ${name} overlay`,
    );
  }
  const credential = await loadRegistryCredential(repository, runner, "read");
  for (const namespace of namespaces) {
    await awaitNamespace(repository, runner, namespace, timeout);
    await applyRegistryPullSecret(repository, runner, namespace, credential);
  }
}
