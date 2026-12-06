import type { Component, Repository } from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

const factsComponent = "kore-platform-config";
const factsKey = "backupFacts";
const jobKey = "backupJob";

function takesFacts(repository: Repository, component: Component): boolean {
  return (
    component.name === factsComponent &&
    repository.environment.features?.["database-backups"] === true &&
    repository.backupFacts !== undefined
  );
}

export function backupFactsValueText(
  repository: Repository,
  component: Component,
): string | undefined {
  if (!takesFacts(repository, component)) {
    return undefined;
  }
  return JSON.stringify({
    [factsKey]: repository.backupFacts,
    [jobKey]: backupJobInputs(repository),
  });
}

export function backupFactsHelmArgs(
  repository: Repository,
  component: Component,
): string[] {
  if (!takesFacts(repository, component)) {
    return [];
  }
  return [
    "--set-json",
    `${factsKey}=${JSON.stringify(repository.backupFacts)}`,
    "--set-json",
    `${jobKey}=${JSON.stringify(backupJobInputs(repository))}`,
  ];
}
