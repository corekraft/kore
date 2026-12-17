import { readFile as readFileFromDisk } from "node:fs/promises";
import {
  featureEnabled,
  loadRepository,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { endpointOf, pathStyleOf, requiredValue } from "./backup-config.js";
import {
  canaryDrillDeps,
  outsidePrefixRefusal,
} from "./backup-drill-adapters.js";
import { drillEvidenceStore } from "./backup-drill-evidence-store.js";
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

interface ReadCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}

function parseCredentialFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) {
      values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return values;
}

async function readCredentials(
  path: string,
  readFile: (path: string) => Promise<string>,
  log: (line: string) => void,
): Promise<ReadCredentials> {
  let text: string;
  try {
    text = await readFile(path);
  } catch (error) {
    log("credential present: no");
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    throw new Error(
      `the drill S3 read credential file ${path} could not be read (${code}): check that the file exists and holds the read identity; nothing was read`,
      { cause: error },
    );
  }
  const values = parseCredentialFile(text);
  const accessKeyId = values["AWS_ACCESS_KEY_ID"];
  const secretAccessKey = values["AWS_SECRET_ACCESS_KEY"];
  if (!accessKeyId || !secretAccessKey) {
    log("credential present: no");
    const missing = [
      ...(accessKeyId ? [] : ["AWS_ACCESS_KEY_ID"]),
      ...(secretAccessKey ? [] : ["AWS_SECRET_ACCESS_KEY"]),
    ];
    throw new Error(
      `the drill S3 read credential file ${path} has no value for ${missing.join(", ")}: add those keys to the file; no value was read or printed, and nothing was read from the canary`,
    );
  }
  log("credential present: yes");
  return { accessKeyId, secretAccessKey };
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
  const log = options.log ?? console.log;
  const identity = requiredValue(
    env,
    "KORE_DRILL_IDENTITY_PATH",
    "set the path of the drill-only identity file on kore-agents",
  );
  const credentials = await readCredentials(
    env["KORE_DRILL_S3_ENV_PATH"] ?? drillS3EnvPath,
    options.readFile ?? ((path) => readFileFromDisk(path, "utf8")),
    log,
  );
  const storage = {
    target: {
      endpoint: endpointOf(
        requiredValue(
          env,
          "KORE_BACKUP_ENDPOINT",
          "set the target's endpoint origin, for example https://s3.example.com",
        ),
      ),
      bucket: drillCanaryBucket,
      region: requiredValue(
        env,
        "KORE_BACKUP_REGION",
        "set the target's region",
      ),
      pathStyle: pathStyleOf(env["KORE_BACKUP_PATH_STYLE"]),
    },
    credentials,
  };
  const primary = await canaryPrimary(repository, options.runner);
  return {
    features: repository.environment.features ?? {},
    refuseOutsidePrefix: outsidePrefixRefusal(storage, environment),
    canary: canaryDrillDeps({
      storage,
      server: {
        repository,
        runner: options.runner,
        cell: {
          namespace: drillCanaryNamespace,
          cluster: drillCanaryCluster,
          primary,
        },
      },
      identity,
      scratch: drillScratchDatabase,
      table: drillCanaryTable,
    }),
    evidence: drillEvidenceStore(
      `${repository.root}/.kore/exports/${environment}/drill-evidence.jsonl`,
    ),
  };
}
