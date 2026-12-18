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
import { clusterDrillTarget, localDrillTarget } from "./backup-drill-target.js";
import type { WeeklyDrillDeps } from "./backup-main.js";
import { databaseBackupsFlag } from "./backup-records.js";

export const drillCanaryNamespace = "backup-canary";
export const drillCanaryCluster = "canary-db";
export const drillCanaryBucket = "kore-backups";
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

async function canaryPrimary(
  repository: Repository,
  runner: Runner,
): Promise<string> {
  const result = await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      drillCanaryNamespace,
      "get",
      "cluster.postgresql.cnpg.io",
      drillCanaryCluster,
      "-o",
      "jsonpath={.status.currentPrimary}",
    ],
    { capture: true },
  );
  const primary = result.stdout.trim();
  if (primary === "") {
    throw new Error(
      `the canary database ${drillCanaryNamespace}/${drillCanaryCluster} names no current primary yet: check it with kubectl get cluster.postgresql.cnpg.io ${drillCanaryCluster} in ${drillCanaryNamespace}, then run the drill again; nothing was read`,
    );
  }
  return primary;
}

export async function weeklyDrillDepsOf(
  options: WeeklyDrillDepsOptions,
): Promise<WeeklyDrillDeps | undefined> {
  const { environment, env } = options;
  const repository = await (options.load ?? loadRepository)(environment);
  if (!featureEnabled(repository.environment, databaseBackupsFlag)) {
    return undefined;
  }
  const { identity, storage } = await drillAccessOf({
    env,
    bucket: drillCanaryBucket,
    credentialPath: env["KORE_DRILL_S3_ENV_PATH"] ?? drillS3EnvPath,
    log: options.log ?? console.log,
    readFile: options.readFile,
  });
  const target = env["PGHOST"]
    ? localDrillTarget(options.runner, env["KORE_DRILL_PG_BIN"])
    : clusterDrillTarget(repository, options.runner, {
        namespace: drillCanaryNamespace,
        cluster: drillCanaryCluster,
        primary: await canaryPrimary(repository, options.runner),
      });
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
    }),
    evidence: drillEvidenceStore(
      `${repository.root}/.kore/exports/${environment}/drill-evidence.jsonl`,
    ),
  };
}
