import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { controllerCredentials } from "./backup-controller-credentials.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import {
  assertManifestDescribes,
  type CheckedRestore,
} from "./restore-target-checks.js";

const RESTORE = "kore data restore";

export interface PulledBackup {
  manifest: BackupManifest;
  ciphertext: string;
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
    await admin.get(object.manifest),
    object.manifest,
  );
  assertManifestDescribes(manifest, object);
  return { manifest, ciphertext: await admin.get(object.object) };
}
