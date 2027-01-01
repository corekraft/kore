import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { controllerCredentials } from "./backup-controller-credentials.js";
import { parseOpenBaoSnapshotObject } from "./backup-layout.js";
import {
  OpenBaoRefusedError,
  parseOpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import {
  DRILL_TICKET,
  checkDrillRecord,
  type DrillRecord,
} from "./restore-openbao-checks.js";
import { checkOpenBaoSnapshot } from "./restore-openbao.js";

const RESTORE = "kore data openbao-restore";
const SNAPSHOT_SUFFIX = ".snap.age";
const HOUR_MS = 60 * 60 * 1000;

export interface OpenBaoDrillRecordReader {
  read(): Promise<DrillRecord | undefined>;
}

export function openBaoDrillRecordReader(): OpenBaoDrillRecordReader {
  return {
    async read(): Promise<never> {
      throw new OpenBaoRefusedError(
        `no drill recorder yet: the recorder that writes the drill record is not built yet; ${DRILL_TICKET} builds it, and no flag or file path lets a person hand a record to the OpenBao restore`,
      );
    },
  };
}

export interface OpenBaoRestoreReadOptions {
  identity?: string | undefined;
  from?: string | undefined;
  overwriteData: boolean;
  inCluster: boolean;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

export interface OpenBaoRestoreCheck {
  name: string;
  passed: boolean;
}

export interface OpenBaoRestoreReadResult {
  environment: string;
  snapshotId: string;
  snapshotDate: string;
  ageHours: number;
  drillDate: string;
  checks: OpenBaoRestoreCheck[];
}

interface OpenBaoReadGate {
  target: NonNullable<Repository["environment"]["backup"]>["target"];
  sealKeyId: string;
  environment: string;
  identity: string;
  from: ReturnType<typeof parseOpenBaoSnapshotObject> | undefined;
}

function readGate(
  repository: Repository,
  options: OpenBaoRestoreReadOptions,
): OpenBaoReadGate {
  const { environment } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    throw new OpenBaoRefusedError(
      `no backup.target is declared for ${environment.name}, so there is no OpenBao snapshot to restore; declare backup.target in the ${environment.name} overlay`,
    );
  }
  if (options.inCluster) {
    throw new OpenBaoRefusedError(
      `${RESTORE} never runs from a job or a pod; run it from the controller's terminal, where the read credential is held`,
    );
  }
  if (options.overwriteData) {
    throw new OpenBaoRefusedError(
      `${RESTORE} has no --overwrite-data path: it never replaces OpenBao data; drop --overwrite-data`,
    );
  }
  const identity =
    options.identity ?? (options.env ?? process.env)["SOPS_AGE_KEY_FILE"];
  if (!identity) {
    throw new OpenBaoRefusedError(
      "restore needs your age identity: pass --identity <path to your age key file> or set SOPS_AGE_KEY_FILE; Kore passes the path to age and never reads the key",
    );
  }
  const sealKeyId = repository.openbaoSealKeyId;
  if (sealKeyId === undefined || sealKeyId === "") {
    throw new OpenBaoRefusedError(
      `the OpenBao seal key id is not set for ${environment.name}: set current_key_id in the static seal block of a values file the OpenBao render reads for ${environment.name}, and keep openbao-snapshots on`,
    );
  }
  const from =
    options.from === undefined
      ? undefined
      : parseOpenBaoSnapshotObject(options.from, environment.name);
  return {
    target: declared.target,
    sealKeyId,
    environment: environment.name,
    identity,
    from,
  };
}

function newestSnapshot(
  keys: readonly string[],
  environment: string,
): ReturnType<typeof parseOpenBaoSnapshotObject> {
  const snapshots = keys
    .filter((key) => key.endsWith(SNAPSHOT_SUFFIX))
    .map((key) => parseOpenBaoSnapshotObject(key, environment));
  if (snapshots.length === 0) {
    throw new OpenBaoRefusedError(
      `the backup target holds no OpenBao snapshot for ${environment}; the daily OpenBao snapshot job writes one under ${environment}/<namespace>/<cluster>/raft/, so wait for its first run, or check that the job is on`,
    );
  }
  const holders = [
    ...new Set(
      snapshots.map(({ namespace, cluster }) => `${namespace}/${cluster}`),
    ),
  ];
  if (holders.length > 1) {
    throw new OpenBaoRefusedError(
      `the backup target holds OpenBao snapshots of more than one OpenBao in ${environment} (${holders.join(", ")}); this command restores the newest snapshot of one OpenBao, so ask the owner which OpenBao to restore`,
    );
  }
  return [...snapshots].sort((a, b) => a.file.localeCompare(b.file))[
    snapshots.length - 1
  ]!;
}

function ageHoursSince(createdAt: string, now: Date): number {
  const age = (now.getTime() - Date.parse(createdAt)) / HOUR_MS;
  return Math.round(age * 10) / 10;
}

export async function readOpenBaoRestore(
  repository: Repository,
  runner: Runner,
  options: OpenBaoRestoreReadOptions,
  reader: OpenBaoDrillRecordReader,
  judge: (record: DrillRecord, now: Date) => boolean,
): Promise<OpenBaoRestoreReadResult> {
  const gate = readGate(repository, options);
  const read = await controllerCredentials(
    runner,
    repository.root,
    gate.environment,
    `${gate.target.credentials.secret}-read`,
    { rerun: RESTORE, identity: gate.identity },
  );
  const admin = s3ObjectAdmin({ target: gate.target, credentials: read });
  const object =
    gate.from ??
    newestSnapshot(await admin.list(`${gate.environment}/`), gate.environment);
  const manifest = await admin.get(object.manifest);
  const stored = Buffer.from(await admin.get(object.object));
  checkOpenBaoSnapshot(
    { object: object.object, stored, manifest },
    { environment: gate.environment, sealKeyId: gate.sealKeyId },
  );
  const snapshotId = object.file.slice(0, -SNAPSHOT_SUFFIX.length);
  const snapshotDate = parseOpenBaoSnapshotManifest(
    manifest,
    object.manifest,
  ).createdAt;
  const now = (options.now ?? (() => new Date()))();
  const record = await reader.read();
  checkDrillRecord(
    record,
    {
      environment: gate.environment,
      snapshotId,
      sealKeyId: gate.sealKeyId,
    },
    now,
    judge,
  );
  return {
    environment: gate.environment,
    snapshotId,
    snapshotDate,
    ageHours: ageHoursSince(snapshotDate, now),
    drillDate: record!.date,
    checks: [
      { name: "target", passed: true },
      { name: "manifest", passed: true },
      { name: "drill record", passed: true },
    ],
  };
}
