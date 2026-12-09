import type { Component, Repository } from "../config/index.js";
import { componentGatedOff, enabledComponents } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { errorMessage, helmReleaseStatus } from "./probe.js";
import { isTransientApiError, pause } from "./readiness-poll.js";

const RELEASE_STATUS_RETRIES = 2;

async function releaseStatusWithRetry(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  for (let retry = 0; ; retry++) {
    try {
      await helmReleaseStatus(repository, runner, component);
      return;
    } catch (error) {
      if (
        retry >= RELEASE_STATUS_RETRIES ||
        !isTransientApiError(errorMessage(error))
      ) {
        throw error;
      }
      await pause();
    }
  }
}

export async function gatedReleaseProblem(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (component.kind === "manifest") {
    return undefined;
  }
  const { name, namespace, featureFlag } = component;
  const { name: environment } = repository.environment;
  try {
    await releaseStatusWithRetry(repository, runner, component);
  } catch (error) {
    if (
      error instanceof CommandError &&
      /release: not found/.test(error.result.stderr)
    ) {
      return undefined;
    }
    return `${name} is gated off (feature ${featureFlag} is off in ${environment}) but kore cannot check whether its release remains in ${namespace}: ${errorMessage(error)}`;
  }
  return `${name} is gated off (feature ${featureFlag} is off in ${environment}) but its release is still installed in ${namespace}; run kore platform uninstall ${name} --environment ${environment} --yes to remove it, or turn feature ${featureFlag} back on`;
}

export async function orphanedGatedComponents(
  repository: Repository,
  runner: Runner,
): Promise<{ component: Component; problem: string }[]> {
  const orphans: { component: Component; problem: string }[] = [];
  for (const component of repository.catalog.components) {
    if (!componentGatedOff(repository.environment, component)) {
      continue;
    }
    const problem = await gatedReleaseProblem(repository, runner, component);
    if (problem) {
      orphans.push({ component, problem });
    }
  }
  return orphans;
}

export async function assertNoOrphanedReleases(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const orphans = await orphanedGatedComponents(repository, runner);
  if (orphans.length) {
    throw new Error(orphans.map(({ problem }) => problem).join("; "));
  }
}

export async function managedNamespaces(
  repository: Repository,
  runner: Runner,
): Promise<string[]> {
  const orphans = await orphanedGatedComponents(repository, runner);
  return [
    ...new Set(
      [
        ...enabledComponents(repository),
        ...orphans.map(({ component }) => component),
      ].map(({ namespace }) => namespace),
    ),
  ].sort();
}
