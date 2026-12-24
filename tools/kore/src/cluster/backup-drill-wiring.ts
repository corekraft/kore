import {
  featureEnabled,
  loadRepository,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  canaryDrillDeps,
  outsidePrefixRefusal,
} from "./backup-drill-adapters.js";
import { drillAccessOf } from "./backup-drill-access.js";
import { drillEvidenceStore } from "./backup-drill-evidence-store.js";
import { localDrillTarget } from "./backup-drill-target.js";
import type { WeeklyDrillDeps } from "./backup-main.js";
import { databaseBackupsFlag } from "./backup-records.js";

export const drillScratchDatabase = "canary_drill";
export const drillCanaryTable = "canary_rows";
export const drillS3EnvPath = "/var/lib/kore-drill/s3-read.env";

export interface WeeklyDrillDepsOptions {
  environment: string;
  env: NodeJS.ProcessEnv;
  runner: Runner;
  load?: (environment: string) => Promise<Repository>;
  readFile?: (path: string) => Promise<string>;
  log?: (line: string) => void;
}

export async function weeklyDrillDepsOf(
  options: WeeklyDrillDepsOptions,
): Promise<WeeklyDrillDeps | undefined> {
  const { environment, env } = options;
  const repository = await (options.load ?? loadRepository)(environment);
  if (!featureEnabled(repository.environment, databaseBackupsFlag)) {
    return undefined;
  }
  if (!env["PGHOST"]) {
    throw new Error(
      `PGHOST is not set: the weekly drill runs under ${databaseBackupsFlag} and restores into the local PostgreSQL on its socket, which makes no cluster call. Set PGHOST to the socket directory of that server (kore-weekly-drill.service sets it to its runtime directory), then run the drill again; nothing was read`,
    );
  }
  const bucket = repository.environment.backup?.target.bucket;
  if (bucket === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment}, so the weekly drill has no bucket to read; declare backup.target in the ${environment} overlay, and nothing was read`,
    );
  }
  const { identity, storage } = await drillAccessOf({
    env,
    bucket,
    credentialPath: env["KORE_DRILL_S3_ENV_PATH"] ?? drillS3EnvPath,
    log: options.log ?? console.log,
    readFile: options.readFile,
  });
  const target = localDrillTarget(options.runner, env["KORE_DRILL_PG_BIN"]);
  return {
    features: repository.environment.features ?? {},
    refuseOutsidePrefix: outsidePrefixRefusal(storage, environment),
    canary: canaryDrillDeps({
      storage,
      runner: options.runner,
      server: { target },
      identity,
      scratch: drillScratchDatabase,
      table: drillCanaryTable,
      environment: repository.environment,
    }),
    evidence: drillEvidenceStore(
      `${repository.root}/.kore/exports/${environment}/drill-evidence.jsonl`,
    ),
  };
}
