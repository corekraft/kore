import {
  featureEnabled,
  platformOwnedDatabases,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { RETAIN_SELECTOR } from "./export-cluster.js";

interface ClusterList {
  items?: { metadata?: { name?: string } }[];
}

function errorText(error: unknown): string {
  if (error instanceof CommandError) {
    return error.result.stderr;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

const rolloutRemedy =
  "Check the cluster with kubectl before rolling out. On a first install, turn database-backups off in the environment overlay and rerun platform up.";

function unreadable(context: string, detail: string, remedy: string): Error {
  return new Error(
    `could not read the retained databases in ${context}: ${detail}. ${remedy}`,
  );
}

function backupFactNames(repository: Repository): string[] {
  const facts = repository.backupFacts;
  if (facts === undefined) {
    throw new Error(
      `the backup facts are not built for ${repository.environment.name}, so the databases to back up are unknown: declare backup.target in the environment overlay, or turn database-backups off (ADR 0155)`,
    );
  }
  return Object.entries(facts.services).flatMap(([service, fact]) => {
    if (fact.backedUpDatabases === undefined) {
      throw new Error(
        `service ${service} has no backedUpDatabases list in the backup facts, so its backed-up databases are unknown: fill the list from its spec.databases before database-backups is on (ADR 0155)`,
      );
    }
    return [...fact.backedUpDatabases];
  });
}

async function retainedClusterNames(
  repository: Repository,
  runner: Runner,
  remedy: string,
): Promise<string[]> {
  const context = repository.environment.kubeContext;
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        context,
        "get",
        "cluster.postgresql.cnpg.io",
        "--all-namespaces",
        "--selector",
        RETAIN_SELECTOR,
        "-o",
        "json",
      ],
      { capture: true },
    ));
  } catch (error) {
    throw unreadable(context, errorText(error), remedy);
  }
  let list: ClusterList;
  try {
    list = JSON.parse(stdout || "{}");
  } catch (error) {
    throw unreadable(context, errorText(error), remedy);
  }
  const names = (list.items ?? [])
    .map((item) => item.metadata?.name ?? "")
    .filter(Boolean);
  return [...new Set(names)].sort();
}

export async function backedUpDatabases(
  repository: Repository,
  runner: Runner,
  remedy: string = rolloutRemedy,
): Promise<string[]> {
  const environment = repository.environment;
  if (!featureEnabled(environment, "database-backups")) {
    throw new Error(
      `database-backups is off in ${environment.name}, so the list of backed-up databases refuses; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
    );
  }
  const backedUp = new Set(backupFactNames(repository));
  const retained = await retainedClusterNames(repository, runner, remedy);
  const context = environment.kubeContext;
  for (const name of platformOwnedDatabases) {
    if (!retained.includes(name)) {
      throw new Error(
        `platform-owned database ${name} is not in the retained databases of ${context}, so its backup would be skipped: check that its claim exists with retentionPolicy: Retain (ADR 0155). ${remedy}`,
      );
    }
  }
  const names = [
    ...new Set([
      ...retained.filter((name) => backedUp.has(name)),
      ...platformOwnedDatabases,
    ]),
  ].sort();
  if (names.length === 0) {
    throw new Error(
      `no database is backed up in ${environment.name}: nothing is declared platform-owned and no retained database is backed up, so the rollout gate would check nothing; declare backup: true on a database or turn database-backups off (ADR 0155)`,
    );
  }
  return names;
}
