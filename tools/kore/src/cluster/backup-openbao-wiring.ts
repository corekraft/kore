import { readFile } from "node:fs/promises";
import type { Runner } from "../runtime/index.js";
import { backupConfigFromEnv, type BackupConfig } from "./backup-config.js";
import { openbaoSnapshotRecorderOf } from "./backup-freshness-api.js";
import {
  openbaoClient,
  runOpenBaoSnapshot,
  type OpenBaoSnapshotDeps,
  type OpenBaoSnapshotOutcome,
} from "./backup-openbao.js";
import { openbaoFetchFor } from "./backup-openbao-tls.js";
import { s3ObjectStore } from "./backup-s3.js";

export const openbaoSnapshotMode = "openbao-snapshot";
export const openbaoAddressVariable = "KORE_OPENBAO_ADDR";
export const openbaoTokenPathVariable = "KORE_OPENBAO_TOKEN_PATH";
export const snapshotJobVariable = "KORE_SNAPSHOT_JOB";
export const snapshotCronJobVariable = "KORE_SNAPSHOT_CRONJOB";

export interface OpenBaoSnapshotRequest {
  env: NodeJS.ProcessEnv;
  runner: Runner;
  now: Date;
  environment: string;
  namespace: string;
  cluster: string;
  recipients: readonly string[];
  sealKeyId: string;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function openbaoSnapshotDepsOf(
  env: NodeJS.ProcessEnv,
  runner: Runner,
  config: BackupConfig,
): OpenBaoSnapshotDeps {
  const address = env[openbaoAddressVariable];
  if (!address) {
    throw new Error(
      `${openbaoAddressVariable} is not set: set it to the address of the OpenBao server the snapshot reads, then run the snapshot again; nothing was read`,
    );
  }
  const tokenPath = env[openbaoTokenPathVariable];
  if (!tokenPath) {
    throw new Error(
      `${openbaoTokenPathVariable} is not set: set it to the projected ServiceAccount token with the audience openbao that the snapshot login reads; OpenBao refuses the default token, so nothing was read`,
    );
  }
  return {
    openbao: openbaoClient(address, openbaoFetchFor(address, env)),
    readJwt: async () => {
      try {
        return (await readFile(tokenPath, "utf8")).trim();
      } catch (error) {
        throw new Error(
          `cannot read the ServiceAccount token at ${tokenPath}: ${messageOf(error)}; mount the projected ServiceAccount token with the audience openbao there, or set ${openbaoTokenPathVariable}`,
        );
      }
    },
    runner,
    store: s3ObjectStore({
      target: config.target,
      credentials: config.credentials,
    }),
    record: openbaoSnapshotRecorderOf(env),
  };
}

function snapshotJobNamesOf(env: NodeJS.ProcessEnv): {
  snapshotJob: string;
  cronJob: string;
} {
  const snapshotJob = env[snapshotJobVariable];
  if (!snapshotJob) {
    throw new Error(
      `${snapshotJobVariable} is not set: the chart reads the Job name of the pod through the downward API as metadata.labels['batch.kubernetes.io/job-name'] and hands it in under this name, so mount that field there, then run the snapshot again; nothing was read`,
    );
  }
  const cronJob = env[snapshotCronJobVariable];
  if (!cronJob) {
    throw new Error(
      `${snapshotCronJobVariable} is not set: the chart hands in the name of the snapshot CronJob under this name, so the job can check that its Job belongs to that CronJob; the platform-config chart sets it from backupJobs.openbaoSnapshotCronJob; check that value, update the platform, then run the snapshot again from its CronJob; nothing was read`,
    );
  }
  return { snapshotJob, cronJob };
}

export async function runOpenBaoSnapshotFor(
  request: OpenBaoSnapshotRequest,
): Promise<OpenBaoSnapshotOutcome> {
  const config = backupConfigFromEnv(request.env);
  const deps = openbaoSnapshotDepsOf(request.env, request.runner, config);
  const names = snapshotJobNamesOf(request.env);
  return await runOpenBaoSnapshot(deps, {
    environment: request.environment,
    namespace: request.namespace,
    cluster: request.cluster,
    kind: config.kind,
    recipients: request.recipients,
    sealKeyId: request.sealKeyId,
    now: request.now,
    cronJob: names.cronJob,
    snapshotJob: names.snapshotJob,
  });
}

export interface OpenBaoSnapshotFlags {
  mode?: string | undefined;
  environment?: string | undefined;
  namespace?: string | undefined;
  cluster?: string | undefined;
  "seal-key-id"?: string | undefined;
  "openbao-snapshots"?: string | undefined;
  recipient?: string[] | undefined;
}

function requiredText(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`--${name} is required`);
  }
  return value;
}

function refuseFlagState(value: string | undefined): void {
  if (value === undefined) {
    throw new Error(
      "--openbao-snapshots is required: the chart hands the openbao-snapshots flag state to the job, so a run with no value refuses before anything is read",
    );
  }
  if (value === "off") {
    throw new Error(
      "--openbao-snapshots is off, so the openbao-snapshot mode refuses before anything is read: the chart renders the job only while the flag is on",
    );
  }
  if (value !== "on") {
    throw new Error(
      `--openbao-snapshots must be on or off, not "${value}", so nothing was read`,
    );
  }
}

export async function runOpenBaoSnapshotFromFlags(
  input: { env: NodeJS.ProcessEnv; runner: Runner; now: Date },
  flags: OpenBaoSnapshotFlags,
): Promise<OpenBaoSnapshotOutcome> {
  refuseFlagState(flags["openbao-snapshots"]);
  return await runOpenBaoSnapshotFor({
    ...input,
    environment: requiredText(flags.environment, "environment"),
    namespace: requiredText(flags.namespace, "namespace"),
    cluster: requiredText(flags.cluster, "cluster"),
    sealKeyId: requiredText(flags["seal-key-id"], "seal-key-id"),
    recipients: flags.recipient ?? [],
  });
}
