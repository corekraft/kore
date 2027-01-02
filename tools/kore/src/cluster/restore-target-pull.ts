import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import {
  s3ObjectAdmin,
  type ObjectAdmin,
  type ObjectReader,
} from "./backup-s3-admin.js";
import type { SignedManifest } from "./backup-signature.js";
import { SIGNATURE_SUFFIX } from "./export-manifest.js";
import {
  assertManifestDescribes,
  type CheckedRestore,
} from "./restore-target-checks.js";

const RESTORE = "kore data restore";

export interface PulledBackup {
  manifest: BackupManifest;
  signed: SignedManifest;
  ciphertext: string;
}

type PullReader = ObjectReader & Pick<ObjectAdmin, "list">;

async function signatureOf(
  admin: PullReader,
  manifestKey: string,
): Promise<string | undefined> {
  const signatureKey = `${manifestKey}${SIGNATURE_SUFFIX}`;
  return (await admin.list(signatureKey)).includes(signatureKey)
    ? await fetchObject(admin, signatureKey)
    : undefined;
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
    { rerun: RESTORE },
  );
  const admin = s3ObjectAdmin({ target, credentials: read });
  const manifestText = await fetchObject(admin, object.manifest);
  const manifest = parseBackupManifest(manifestText, object.manifest);
  assertManifestDescribes(manifest, object);
  const signature = await signatureOf(admin, object.manifest);
  return {
    manifest,
    signed: { key: object.manifest, bytes: manifestText, signature },
    ciphertext: await fetchObject(admin, object.object),
  };
}
