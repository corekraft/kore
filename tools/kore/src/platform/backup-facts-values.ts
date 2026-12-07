import {
  serviceNamespace,
  type Component,
  type Repository,
} from "../config/index.js";
import {
  backupCopyDocuments,
  type BackedUpDatabase,
} from "../security/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

const factsComponent = "kore-platform-config";
const factsKey = "backupFacts";
const jobKey = "backupJob";
const copyKey = "backupCopyDocuments";

function takesFacts(repository: Repository, component: Component): boolean {
  return (
    component.name === factsComponent &&
    repository.environment.features?.["database-backups"] === true &&
    repository.backupFacts !== undefined
  );
}

function copyDatabases(repository: Repository): BackedUpDatabase[] {
  return Object.entries(repository.backupFacts?.services ?? {}).flatMap(
    ([service, fact]) =>
      (fact.backedUpDatabases ?? []).map((database) => ({
        database,
        claimNamespace: serviceNamespace(service, repository.environment.name),
      })),
  );
}

function copyDocuments(repository: Repository) {
  return backupCopyDocuments(repository.environment, copyDatabases(repository));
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
    [copyKey]: copyDocuments(repository),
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
    "--set-json",
    `${copyKey}=${JSON.stringify(copyDocuments(repository))}`,
  ];
}
