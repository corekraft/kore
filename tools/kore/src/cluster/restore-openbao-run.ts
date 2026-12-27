import type { Repository } from "../config/index.js";
import { sealKeyRefusals } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backupJobNamespace } from "./backup-records.js";
import { controllerCredentials } from "./backup-controller-credentials.js";
import { parseOpenBaoSnapshotObject } from "./backup-layout.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import { MANIFEST_SUFFIX } from "./export-manifest.js";
import {
  checkOpenBaoSnapshot,
  decryptOpenBaoSnapshot,
} from "./restore-openbao.js";

const RESTORE = "kore data openbao-restore";
const SNAPSHOT_SUFFIX = ".snap.age";
const UNPROVEN =
  "the restore into a self-initialised instance is proven only in the rebuild drill";
const RULE = "apply no setup of an OpenBao store before the restore";

export const openBaoRestoreServiceAccount = "kore-backup-openbao-restore";
export const openBaoRestoreNamespace = backupJobNamespace;

export interface OpenBaoStatus {
  initialized: boolean;
  sealed: boolean;
  populated: boolean;
}

export interface OpenBaoRestoreAccess {
  status(): Promise<OpenBaoStatus>;
  restore(snapshot: Buffer): Promise<void>;
}

export interface OpenBaoRestoreOptions {
  identity?: string | undefined;
  overwriteData: boolean;
  yes: boolean;
  inCluster: boolean;
  env?: NodeJS.ProcessEnv;
}

export interface OpenBaoRestoreResult {
  restored: true;
  source: "target";
  object: string;
  sha256: string;
  proven: false;
  unproven: string;
  rule: string;
}

type BackupTarget = NonNullable<Repository["environment"]["backup"]>["target"];

interface Gate {
  identity: string;
  target: BackupTarget;
  sealKeyId: string;
}

function gate(repository: Repository, options: OpenBaoRestoreOptions): Gate {
  const { environment } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}, so there is no OpenBao snapshot to restore; declare backup.target in the ${environment.name} overlay. Nothing was read.`,
    );
  }
  if (options.inCluster) {
    throw new Error(
      `${RESTORE} never runs from a job or a pod; run it from the controller's terminal, where the read credential is held. Nothing was read or decrypted.`,
    );
  }
  if (options.overwriteData && !options.yes) {
    throw new Error(
      "--overwrite-data replaces the existing OpenBao data and requires --yes. Nothing was read or decrypted.",
    );
  }
  const identity =
    options.identity ?? (options.env ?? process.env)["SOPS_AGE_KEY_FILE"];
  if (!identity) {
    throw new Error(
      "restore needs your age identity: pass --identity <path to your age key file> or set SOPS_AGE_KEY_FILE; Kore passes the path to age and never reads the key. Nothing was read or decrypted.",
    );
  }
  const [refusal] = sealKeyRefusals(environment, repository.openbaoSealKeyId);
  if (refusal !== undefined) {
    throw new Error(`${refusal}. Nothing was read or decrypted.`);
  }
  return {
    identity,
    target: declared.target,
    sealKeyId: repository.openbaoSealKeyId!,
  };
}

export function checkOpenBaoRestore(
  repository: Repository,
  options: OpenBaoRestoreOptions,
): string {
  return gate(repository, options).identity;
}

export function newestOpenBaoSnapshot(
  keys: readonly string[],
  environment: string,
): string {
  const snapshots = keys
    .filter((key) => key.endsWith(SNAPSHOT_SUFFIX))
    .map((key) => parseOpenBaoSnapshotObject(key, environment));
  if (snapshots.length === 0) {
    throw new Error(
      `the backup target holds no OpenBao snapshot for ${environment}; nothing was read or decrypted. The daily OpenBao snapshot job writes one under ${environment}/<namespace>/<cluster>/raft/, so wait for its first run, or check that the job is on.`,
    );
  }
  const holders = [
    ...new Set(
      snapshots.map(({ namespace, cluster }) => `${namespace}/${cluster}`),
    ),
  ];
  if (holders.length > 1) {
    throw new Error(
      `the backup target holds OpenBao snapshots of more than one OpenBao in ${environment} (${holders.join(", ")}); this command restores the newest snapshot of one OpenBao, so nothing was read or decrypted. Ask the owner which OpenBao to restore.`,
    );
  }
  const newest = [...snapshots].sort((a, b) => a.file.localeCompare(b.file));
  return newest[newest.length - 1]!.object;
}

export function requireFreshAndUnsealed(
  status: OpenBaoStatus,
  environment: string,
  options: OpenBaoRestoreOptions,
): void {
  if (!status.initialized) {
    throw new Error(
      `OpenBao is not initialised, so nothing was restored. Wait until OpenBao initialises fresh on the rebuilt box, then rerun ${RESTORE}.`,
    );
  }
  if (status.sealed) {
    throw new Error(
      `OpenBao is sealed, so nothing was restored. Wait until auto-unseal finishes, then rerun ${RESTORE}.`,
    );
  }
  if (status.populated && !(options.overwriteData && options.yes)) {
    throw new Error(
      `OpenBao in ${environment} holds data, and the restore targets a fresh instance, so nothing was restored. Repeat with --overwrite-data --yes to replace it.`,
    );
  }
}

const REFUSED_ACCESS = `the OpenBao snapshot restore cannot reach OpenBao yet: the Kubernetes login role of the ServiceAccount ${openBaoRestoreServiceAccount} in namespace ${openBaoRestoreNamespace} is not on. That role must be on before the fresh OpenBao first starts. It needs its own login mount and update on one restore path. Nothing was written to OpenBao. Build that access behind the OpenBao restore interface, as part of Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660).`;

export function openBaoRestoreAccess(): OpenBaoRestoreAccess {
  const refuse = async (): Promise<never> => {
    throw new Error(REFUSED_ACCESS);
  };
  return { status: refuse, restore: refuse };
}

async function decryptWithAge(
  runner: Runner,
  identity: string,
  bytes: Buffer,
): Promise<Buffer> {
  const result = await runner.run(
    "age",
    ["--decrypt", "--identity", identity],
    { capture: true, inputBytes: bytes, output: "bytes" },
  );
  if (result.stdoutBytes === undefined) {
    throw new Error(
      "age printed no plaintext for the snapshot, so nothing was restored; check that the identity named by --identity is one of the snapshot's recipients",
    );
  }
  return result.stdoutBytes;
}

export async function restoreOpenBaoSnapshot(
  repository: Repository,
  runner: Runner,
  options: OpenBaoRestoreOptions,
  access: OpenBaoRestoreAccess,
): Promise<OpenBaoRestoreResult> {
  const { identity, target, sealKeyId } = gate(repository, options);
  const { name } = repository.environment;
  const read = await controllerCredentials(
    runner,
    repository.root,
    name,
    `${target.credentials.secret}-read`,
    RESTORE,
  );
  const admin = s3ObjectAdmin({ target, credentials: read });
  const object = newestOpenBaoSnapshot(await admin.list(`${name}/`), name);
  const manifest = await admin.get(`${object}${MANIFEST_SUFFIX}`);
  const stored = Buffer.from(await admin.get(object));
  const snapshot = { object, stored, manifest };
  const expected = { environment: name, sealKeyId };
  const checked = checkOpenBaoSnapshot(snapshot, expected);
  requireFreshAndUnsealed(await access.status(), name, options);
  const decrypted = await decryptOpenBaoSnapshot(snapshot, expected, (bytes) =>
    decryptWithAge(runner, identity, bytes),
  );
  await access.restore(decrypted.plaintext);
  return {
    restored: true,
    source: "target",
    object: checked.object,
    sha256: checked.sha256,
    proven: false,
    unproven: UNPROVEN,
    rule: RULE,
  };
}
