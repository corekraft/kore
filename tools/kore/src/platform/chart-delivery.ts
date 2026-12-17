import { readFile } from "node:fs/promises";
import {
  absolute,
  acmeDns01Values,
  chartDeliveryValues,
  componentValues,
  configDeliveryRelease,
  featureEnabled,
  helmInstalledComponents,
  type Component,
  type Repository,
} from "../config/index.js";
import { describeSigners, isReleaseLock } from "./release-lock.js";
import { featureFreeCharts } from "./feature-free-charts.js";
import { backupFactsValueText } from "./backup-facts-values.js";
import { suborgListenersValueText } from "./suborg-listeners.js";
import { canaryProberValueText } from "./canary-prober-values.js";

async function valuesTexts(
  repository: Repository,
  component: Component,
  domain: string,
): Promise<string[]> {
  const texts: string[] = [];
  for (const file of componentValues(repository, component)) {
    const path = absolute(repository, file);
    try {
      texts.push(await readFile(path, "utf8"));
    } catch (error) {
      throw new Error(
        `${component.name} values file ${path} is unreadable: ${String(error)}; restore the file named in ${repository.environment.name}'s componentValues`,
      );
    }
  }
  const features = repository.environment.features ?? {};
  if (
    component.kind === "local-chart" &&
    !featureFreeCharts.has(component.name) &&
    Object.keys(features).length > 0
  ) {
    texts.push(JSON.stringify({ features }));
  }
  const facts = backupFactsValueText(repository, component);
  if (facts !== undefined) {
    texts.push(facts);
  }
  const listeners = suborgListenersValueText(repository, component, domain);
  if (listeners !== undefined) {
    texts.push(listeners);
  }
  const acme = acmeDns01Values(
    repository.environment,
    component.name,
    process.env,
    repository.suborgs ?? [],
    repository.foreignNames ?? [],
  );
  if (acme !== undefined) {
    texts.push(JSON.stringify({ acmeDns01: acme }));
  }
  const prober = canaryProberValueText(repository, component);
  if (prober !== undefined) {
    texts.push(prober);
  }
  return texts;
}

async function releaseValues(
  repository: Repository,
  releases: string[],
  domain: string,
): Promise<Record<string, string[]>> {
  const values: Record<string, string[]> = {};
  for (const component of repository.catalog.components) {
    if (!releases.includes(component.name)) {
      continue;
    }
    const texts = await valuesTexts(repository, component, domain);
    if (texts.length > 0) {
      values[component.name] = texts;
    }
  }
  return values;
}

async function readLock(lockPath: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(lockPath, "utf8"));
  } catch (error) {
    throw new Error(
      `--platform-chart-lock ${lockPath} must be the platform-charts.lock.json of a release: ${String(error)}`,
    );
  }
}

function assertReleaseLock(
  lock: unknown,
  lockPath: string,
  repository: Repository,
): void {
  if (isReleaseLock(lock)) {
    return;
  }
  throw new Error(
    `--platform-chart-lock ${lockPath} is not the release chart lock: it is signed by ${describeSigners(lock)}, and ${repository.environment.name} takes only a lock signed by release automation at a version tag (release.yaml@refs/tags/vX.Y.Z). Pass the platform-charts.lock.json attached to the release; a main chart lock serves a local proof only`,
  );
}

export async function composeChartDelivery(
  repository: Repository,
  lockPath: string | undefined,
  appliedCommit?: string,
): Promise<Repository> {
  const delivered = helmInstalledComponents(repository, false).some(
    (component) => component.name === configDeliveryRelease,
  );
  const managed = repository.environment.provider === "managed";
  if (!delivered && (!managed || lockPath === undefined)) {
    return repository;
  }
  if (lockPath === undefined) {
    throw new Error(
      `--platform-chart-lock <file> is required while platform-argocd-delivery is on in ${repository.environment.name}; pass the platform-charts.lock.json attached to the release`,
    );
  }
  const lock = await readLock(lockPath);
  if (managed) {
    assertReleaseLock(lock, lockPath, repository);
  }
  if (!delivered) {
    return repository;
  }
  const delivery = chartDeliveryValues(repository, lock);
  return {
    ...repository,
    chartDelivery: {
      ...delivery,
      ...(appliedCommit !== undefined &&
      featureEnabled(repository.environment, "applied-revision-header")
        ? { appliedCommit }
        : {}),
      releaseValues: await releaseValues(
        repository,
        Object.keys(delivery.charts),
        delivery.platformDomain,
      ),
    },
  };
}
