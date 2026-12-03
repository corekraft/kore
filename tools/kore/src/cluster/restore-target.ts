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

export async function restoreFromTarget(
  repository: Repository,
  runner: Runner,
  options: TargetRestoreOptions,
): Promise<TargetRestoreResult> {
  const checked = checkTargetRestore(repository, options);
  const { manifest, ciphertext } = await pullBackup(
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
    manifest,
    major,
    ciphertext,
    (armored) => decryptWithAge(runner, checked.identity, armored),
  );
  await loadDump(repository, runner, cell, database, {
    create: options.into !== undefined && !state.exists,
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
