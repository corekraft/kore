import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { assertExpectedCluster } from "./cluster.js";
import { decryptBackup } from "./backup-restore.js";
import {
  checkTargetRestore,
  type TargetRestoreOptions,
} from "./restore-target-checks.js";
import { pullBackup } from "./restore-target-pull.js";
import {
  databaseState,
  loadDump,
  serverMajor,
} from "./restore-target-server.js";
import { targetPrimary } from "./restore.js";

export type { TargetRestoreOptions } from "./restore-target-checks.js";

export interface TargetRestoreResult {
  restored: true;
  source: "target";
  object: string;
  cluster: string;
  database: string;
}

async function decryptWithAge(
  runner: Runner,
  identity: string,
  armored: string,
): Promise<string> {
  const result = await runner.run(
    "age",
    ["--decrypt", "--identity", identity],
    { capture: true, input: armored },
  );
  return result.stdout;
}

function scratchTaken(scratch: string, cluster: string): Error {
  return new Error(
    `--into "${scratch}" names a database that already exists in ${cluster}: --into creates a new scratch database beside the live one and never loads into an existing one, with or without --overwrite-data --yes; pass a new scratch name that no database in ${cluster} has yet; nothing was decrypted, dropped or loaded`,
  );
}

async function refuseTakenScratch(
  repository: Repository,
  runner: Runner,
  object: { namespace: string; cluster: string },
  scratch: string,
): Promise<void> {
  await assertExpectedCluster(repository, runner);
  const primary = await targetPrimary(
    repository,
    runner,
    object.namespace,
    object.cluster,
  );
  const state = await databaseState(
    repository,
    runner,
    { namespace: object.namespace, primary, cluster: object.cluster },
    scratch,
  );
  if (state.exists) {
    throw scratchTaken(scratch, object.cluster);
  }
}

export async function restoreFromTarget(
  repository: Repository,
  runner: Runner,
  options: TargetRestoreOptions,
): Promise<TargetRestoreResult> {
  const checked = checkTargetRestore(repository, options);
  if (options.into !== undefined && "namespace" in checked.object) {
    await refuseTakenScratch(repository, runner, checked.object, options.into);
  }
  const { manifest, signed, ciphertext } = await pullBackup(
    repository,
    runner,
    checked,
  );
  await assertExpectedCluster(repository, runner);
  const { namespace, cluster } = manifest.contents;
  const primary = await targetPrimary(repository, runner, namespace, cluster);
  const cell = { namespace, primary, cluster };
  const database = options.into ?? manifest.contents.database;
  const state = await databaseState(repository, runner, cell, database);
  if (options.into !== undefined && state.exists) {
    throw scratchTaken(options.into, cluster);
  }
  if (!state.exists && options.into === undefined) {
    throw new Error(
      `database ${database} does not exist in ${cluster}; CloudNativePG creates it when the cluster bootstraps, so let the cluster finish bootstrapping, or pass --into <scratch name> to restore into a new scratch database beside it; nothing was decrypted or created`,
    );
  }
  if (state.tables > 0 && !options.overwriteData) {
    throw new Error(
      `database ${database} in ${cluster} is not empty (${state.tables} tables); restore targets a fresh database. Repeat with --overwrite-data --yes to replace it`,
    );
  }
  const major = await serverMajor(repository, runner, cell);
  const plaintext = await decryptBackup(
    signed,
    {
      environment: checked.object.environment,
      database: checked.object.database,
    },
    major,
    ciphertext,
    (armored) => decryptWithAge(runner, checked.identity, armored),
  );
  await loadDump(repository, runner, cell, database, {
    create: options.into !== undefined,
    replace: state.tables > 0,
    plaintext,
  });
  return {
    restored: true,
    source: "target",
    object: checked.object.object,
    cluster,
    database,
  };
}
