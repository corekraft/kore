import {
  configDeliveryRelease,
  enabledComponents,
  helmInstalledComponents,
  namespacedEntry,
  releaseOwner,
  startsAfterDelivery,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { helmReleaseStatus } from "./probe.js";
import { reconcileConfiguration, type ReconcileOptions } from "./reconcile.js";
import { prepareConfigurationRelease } from "./release-prerequisites.js";
import {
  platformKeycloakRelease,
  signinDeferred,
  waitForApplications,
  type ApplicationScope,
} from "./readiness-argocd.js";
import { ReadinessTimeout, pollUntil } from "./readiness-poll.js";
import { readinessFailure } from "./readiness.js";

export { reconcileStagedConfigurations } from "./staged-configuration.js";

export async function reconcileConfigurations(
  repository: Repository,
  runner: Runner,
  options: ReconcileOptions = {},
): Promise<void> {
  const candidates = helmInstalledComponents(repository, false);
  for (const component of candidates) {
    if (
      (component.phase !== "configuration" &&
        component.phase !== "enforcement") ||
      startsAfterDelivery(repository.environment, component)
    ) {
      continue;
    }
    await prepareConfigurationRelease(repository, runner, component);
    if (await handedToArgocd(repository, runner, candidates, component)) {
      continue;
    }
    await reconcileConfiguration(repository, runner, component, options);
  }
}

async function handedToArgocd(
  repository: Repository,
  runner: Runner,
  candidates: readonly Component[],
  component: Component,
): Promise<boolean> {
  if (helmInstalledComponents(repository, true).includes(component)) {
    return false;
  }
  const delivery = candidates.find((c) => c.name === configDeliveryRelease);
  return (
    delivery !== undefined && (await isDeployed(repository, runner, delivery))
  );
}

async function isDeployed(
  repository: Repository,
  runner: Runner,
  release: Component,
): Promise<boolean> {
  try {
    return (
      (await helmReleaseStatus(repository, runner, release)) === "deployed"
    );
  } catch (error) {
    if (
      error instanceof CommandError &&
      /release: not found/.test(error.result.stderr)
    ) {
      return false;
    }
    throw error;
  }
}

function deliveryScope(repository: Repository): ApplicationScope {
  return signinDeferred(repository) ? "platform" : "all";
}

export async function awaitArgocdDelivery(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const components = enabledComponents(repository);
  const owned = components.filter(
    (component) => releaseOwner(repository.environment, component) === "argocd",
  );
  if (owned.length === 0) {
    return;
  }
  const delivery = components.find(
    ({ name }) => name === configDeliveryRelease,
  );
  if (delivery === undefined) {
    throw new Error(
      `${configDeliveryRelease} is not enabled, so the Applications that Argo CD owns cannot be awaited; enable its featureFlag or clear owner: argocd on the releases`,
    );
  }
  await waitForApplications(
    {
      repository,
      runner,
      base: [
        "--context",
        repository.environment.kubeContext,
        "--namespace",
        delivery.namespace,
      ],
    },
    delivery.timeout,
    deliveryScope(repository),
  );
  for (const component of owned) {
    await awaitRelease(repository, runner, component);
  }
}

export async function awaitSigninApplications(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!signinDeferred(repository)) {
    return;
  }
  const components = enabledComponents(repository);
  const keycloak = components.find(
    ({ name }) => name === platformKeycloakRelease,
  );
  if (keycloak === undefined) {
    return;
  }
  const delivery = components.find(
    ({ name }) => name === configDeliveryRelease,
  );
  if (delivery === undefined) {
    throw new Error(
      `${configDeliveryRelease} is not enabled, so the golden-path Applications cannot be awaited; enable its featureFlag`,
    );
  }
  await waitForApplications(
    {
      repository,
      runner,
      base: [
        "--context",
        repository.environment.kubeContext,
        "--namespace",
        delivery.namespace,
      ],
    },
    keycloak.timeout,
    "service",
  );
}

async function awaitRelease(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  try {
    await pollUntil(component.timeout, () =>
      readinessFailure(repository, runner, component),
    );
  } catch (error) {
    if (!(error instanceof ReadinessTimeout)) {
      throw error;
    }
    const [entry = component.name] = component.readiness;
    const { namespace, resource } = namespacedEntry(entry) ?? {
      namespace: component.namespace,
      resource: entry,
    };
    throw new Error(
      `argocd-owned release ${component.name} is not ready after ${component.timeout}: ${error.message}; run kubectl --context ${repository.environment.kubeContext} -n ${namespace} describe ${resource}`,
    );
  }
}
