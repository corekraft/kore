import type { Component, Repository } from "../config/index.js";

const factsComponent = "kore-platform-config";
const factsKey = "backupFacts";

function takesFacts(repository: Repository, component: Component): boolean {
  return (
    component.name === factsComponent && repository.backupFacts !== undefined
  );
}

export function backupFactsValueText(
  repository: Repository,
  component: Component,
): string | undefined {
  if (!takesFacts(repository, component)) {
    return undefined;
  }
  return JSON.stringify({ [factsKey]: repository.backupFacts });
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
  ];
}
