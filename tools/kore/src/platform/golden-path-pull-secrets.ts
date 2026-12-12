import {
  appDeliveryFlag,
  enabledComponents,
  featureEnabled,
  goldenPathAppImagesFlag,
  type Repository,
} from "../config/index.js";
import {
  applyRegistryPullSecret,
  koreManagesRegistryAuth,
  loadRegistryCredential,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { serviceRecords } from "./golden-path-delivery-database-claims.js";
import { deliveredNamespace } from "./golden-path-delivery-namespace-move.js";
import { pollUntil, ReadinessTimeout } from "./readiness-poll.js";

function deliveryTimeout(repository: Repository): string {
  const { name } = repository.environment;
  const component = enabledComponents(repository).find(
    (candidate) => candidate.name === "kore-golden-path-delivery",
  );
  if (component === undefined) {
    throw new Error(
      `kore-golden-path-delivery is not enabled in ${name}, so kore has no wait time for its namespaces; enable its featureFlag in the ${name} overlay`,
    );
  }
  return component.timeout;
}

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
  if (golden === undefined || !koreManagesRegistryAuth(repository)) {
    return;
  }
  const { environment } = repository;
  const appDelivery = featureEnabled(environment, appDeliveryFlag);
  if (!appDelivery && !featureEnabled(environment, goldenPathAppImagesFlag)) {
    return;
  }
  const locked = new Set(
    (repository.applicationImages ?? []).map(({ service }) => service),
  );
  const records = await serviceRecords(repository, runner, golden.revision);
  const namespaces = new Set(
    records
      .filter(
        ({ name }) =>
          (name !== "undercurrent" || golden.undercurrentDelivery === true) &&
          (appDelivery || locked.has(name)),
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
  const timeout = deliveryTimeout(repository);
  const credential = await loadRegistryCredential(repository, runner, "read");
  for (const namespace of namespaces) {
    await awaitNamespace(repository, runner, namespace, timeout);
    await applyRegistryPullSecret(repository, runner, namespace, credential);
  }
}
