import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  backupJobNamespace,
  dailyBackupCronJob,
  databaseBackupsFlag,
  type FreshnessRecord,
} from "./backup-records.js";
import {
  errorText,
  kubectl,
  readFreshness,
  readJobState,
  refuseActiveDump,
} from "./backup-on-demand-read.js";

export interface OnDemandBackupOptions {
  service?: string | undefined;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  waitMs?: number;
  pollMs?: number;
}

export interface OnDemandBackupResult {
  environment: string;
  job: string;
  manifests: FreshnessRecord[];
}

interface Timing {
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  waitMs: number;
  pollMs: number;
}

interface Wait {
  runner: Runner;
  context: string;
  job: string;
  targets: readonly string[];
  baseline: Map<string, FreshnessRecord>;
  timing: Timing;
}

const DEFAULT_WAIT_MS = 60 * 60 * 1000;
const DEFAULT_POLL_MS = 10 * 1000;

function targetsOf(
  repository: Repository,
  service: string | undefined,
): string[] {
  const environment = repository.environment.name;
  const facts = repository.backupFacts;
  if (facts === undefined) {
    throw new Error(
      `the backup facts are not built for ${environment}, so the databases to back up are unknown: declare backup.target in the environment overlay`,
    );
  }
  const services = facts.services;
  if (service !== undefined) {
    const fact = services[service];
    if (fact === undefined) {
      throw new Error(
        `no service named ${service} in the backup facts of ${environment}: the services are ${Object.keys(services).sort().join(", ")}. Pass --service with one of them.`,
      );
    }
    const backedUp = fact.backedUpDatabases ?? [];
    if (backedUp.length === 0) {
      throw new Error(
        `service ${service} backs up no database in ${environment}, so there is no manifest to wait for`,
      );
    }
    return [...backedUp].sort();
  }
  const all = new Set(
    Object.values(services).flatMap((fact) => fact.backedUpDatabases ?? []),
  );
  if (all.size === 0) {
    throw new Error(
      `no database is backed up in ${environment}, so there is no manifest to wait for: declare backup: true on a database`,
    );
  }
  return [...all].sort();
}

function isNewRecord(
  current: FreshnessRecord | undefined,
  baseline: FreshnessRecord | undefined,
): current is FreshnessRecord {
  return current !== undefined && current.time !== baseline?.time;
}

function newManifests(
  targets: readonly string[],
  current: Map<string, FreshnessRecord>,
  baseline: Map<string, FreshnessRecord>,
): { missing: string[]; manifests: FreshnessRecord[] } {
  const manifests: FreshnessRecord[] = [];
  const missing: string[] = [];
  for (const database of targets) {
    const record = current.get(database);
    if (isNewRecord(record, baseline.get(database))) {
      manifests.push(record);
    } else {
      missing.push(database);
    }
  }
  return { missing, manifests };
}

async function startDump(
  runner: Runner,
  context: string,
  job: string,
): Promise<void> {
  try {
    await kubectl(runner, context, [
      "create",
      "job",
      job,
      `--from=cronjob/${dailyBackupCronJob}`,
      "-n",
      backupJobNamespace,
    ]);
  } catch (error) {
    throw new Error(
      `could not start a backup job in ${context}: ${errorText(error)}. The CronJob ${dailyBackupCronJob} must exist in ${backupJobNamespace}; check it with kubectl --context ${context} get cronjob ${dailyBackupCronJob} -n ${backupJobNamespace}`,
    );
  }
}

async function waitForManifests(wait: Wait): Promise<FreshnessRecord[]> {
  const { runner, context, job, targets, baseline, timing } = wait;
  const deadline = timing.now().getTime() + timing.waitMs;
  for (;;) {
    const status = await readJobState(runner, context, job);
    if (status.state === "failed") {
      throw new Error(
        `the backup job ${job} failed: ${status.reason}. Read its log with kubectl --context ${context} logs job/${job} -n ${backupJobNamespace}`,
      );
    }
    const current = await readFreshness(runner, context);
    const { missing, manifests } = newManifests(targets, current, baseline);
    if (missing.length === 0) {
      return manifests;
    }
    if (status.state === "complete") {
      throw new Error(
        `the backup job ${job} completed without recording a manifest for ${missing.join(", ")}`,
      );
    }
    if (timing.now().getTime() >= deadline) {
      throw new Error(
        `the backup job ${job} recorded no new manifest for ${missing.join(", ")} within the ${Math.round(timing.waitMs / 1000)}-second wait; it may still be running: check it with kubectl --context ${context} get job ${job} -n ${backupJobNamespace}`,
      );
    }
    await timing.sleep(timing.pollMs);
  }
}

export async function runOnDemandBackup(
  repository: Repository,
  runner: Runner,
  options: OnDemandBackupOptions = {},
): Promise<OnDemandBackupResult> {
  const environment = repository.environment;
  if (!featureEnabled(environment, databaseBackupsFlag)) {
    throw new Error(
      `database-backups is off in ${environment.name}, so no backup job was started; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
  const timing: Timing = {
    now: options.now ?? (() => new Date()),
    sleep:
      options.sleep ??
      ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))),
    waitMs: options.waitMs ?? DEFAULT_WAIT_MS,
    pollMs: options.pollMs ?? DEFAULT_POLL_MS,
  };
  const context = environment.kubeContext;
  const targets = targetsOf(repository, options.service);
  await refuseActiveDump(runner, context);
  const baseline = await readFreshness(runner, context);
  const stamp = timing.now().toISOString().replace(/\D/g, "").slice(0, 14);
  const job = `${dailyBackupCronJob}-manual-${stamp}`;
  await startDump(runner, context, job);
  const manifests = await waitForManifests({
    runner,
    context,
    job,
    targets,
    baseline,
    timing,
  });
  return { environment: environment.name, job, manifests };
}
