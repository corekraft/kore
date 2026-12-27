import { readFile } from "node:fs/promises";
import { loadRepository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backupConfigFromEnv, type BackupConfig } from "./backup-config.js";
import { inClusterFreshnessStore } from "./backup-freshness-api.js";
import { openbaoSnapshotRecordOf } from "./backup-freshness.js";
import {
  openbaoClient,
  runOpenBaoSnapshot,
  type OpenBaoSnapshotDeps,
  type OpenBaoSnapshotOutcome,
} from "./backup-openbao.js";
import { s3ObjectStore } from "./backup-s3.js";

export const openbaoSnapshotMode = "openbao-snapshot";
export const openbaoAddressVariable = "KORE_OPENBAO_ADDR";
export const openbaoTokenPathVariable = "KORE_OPENBAO_TOKEN_PATH";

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

function openbaoSnapshotRecorder(
  env: NodeJS.ProcessEnv,
): NonNullable<OpenBaoSnapshotDeps["record"]> {
  const store = inClusterFreshnessStore(env);
  return async (manifest, body) => {
    const record = openbaoSnapshotRecordOf(manifest, body);
    await store.put(record.database, JSON.stringify(record));
  };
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
    openbao: openbaoClient(address),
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
    record: openbaoSnapshotRecorder(env),
  };
}

export async function runOpenBaoSnapshotFor(
  request: OpenBaoSnapshotRequest,
): Promise<OpenBaoSnapshotOutcome> {
  const config = backupConfigFromEnv(request.env);
  return await runOpenBaoSnapshot(
    openbaoSnapshotDepsOf(request.env, request.runner, config),
    {
      environment: request.environment,
      namespace: request.namespace,
      cluster: request.cluster,
      kind: config.kind,
      recipients: request.recipients,
      sealKeyId: request.sealKeyId,
      now: request.now,
    },
  );
}

export interface OpenBaoSnapshotFlags {
  mode?: string | undefined;
  environment?: string | undefined;
  namespace?: string | undefined;
  cluster?: string | undefined;
  "seal-key-id"?: string | undefined;
  recipient?: string[] | undefined;
}

function requiredText(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`--${name} is required`);
  }
  return value;
}

export async function openbaoSnapshotWiringOf(
  flags: OpenBaoSnapshotFlags,
): Promise<{ features: Record<string, boolean> } | undefined> {
  if (flags.mode !== openbaoSnapshotMode) {
    return undefined;
  }
  const repository = await loadRepository(
    requiredText(flags.environment, "environment"),
  );
  return { features: repository.environment.features ?? {} };
}

export async function runOpenBaoSnapshotFromFlags(
  input: { env: NodeJS.ProcessEnv; runner: Runner; now: Date },
  flags: OpenBaoSnapshotFlags,
): Promise<OpenBaoSnapshotOutcome> {
  return await runOpenBaoSnapshotFor({
    ...input,
    environment: requiredText(flags.environment, "environment"),
    namespace: requiredText(flags.namespace, "namespace"),
    cluster: requiredText(flags.cluster, "cluster"),
    sealKeyId: requiredText(flags["seal-key-id"], "seal-key-id"),
    recipients: flags.recipient ?? [],
  });
}
