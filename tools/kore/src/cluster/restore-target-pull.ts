import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { s3ObjectAdmin, type ObjectReader } from "./backup-s3-admin.js";
import {
  assertManifestDescribes,
  type CheckedRestore,
} from "./restore-target-checks.js";

const RESTORE = "kore data restore";

export interface PulledBackup {
  manifest: BackupManifest;
  ciphertext: string;
}

async function fetchObject(admin: ObjectReader, key: string): Promise<string> {
  try {
    return await admin.get(key);
  } catch (error) {
    throw new Error(
      `${errorText(error)}; check backup.target.endpoint and the network, then rerun ${RESTORE}`,
    );
  }
}

export async function pullBackup(
  repository: Repository,
  runner: Runner,
  checked: CheckedRestore,
): Promise<PulledBackup> {
  const { object, target } = checked;
  const read = await controllerCredentials(
    runner,
    repository.root,
    repository.environment.name,
    `${target.credentials.secret}-read`,
    RESTORE,
  );
  const admin = s3ObjectAdmin({ target, credentials: read });
  const manifest = parseBackupManifest(
    await fetchObject(admin, object.manifest),
    object.manifest,
  );
  assertManifestDescribes(manifest, object);
  return { manifest, ciphertext: await fetchObject(admin, object.object) };
}
