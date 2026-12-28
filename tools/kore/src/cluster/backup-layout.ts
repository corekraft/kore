import { MANIFEST_SUFFIX } from "./export-manifest.js";

export const SEGMENT = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export interface BackupTarget {
  environment: string;
  namespace: string;
  cluster: string;
  database: string;
}

export interface ServicePath {
  organization: string;
  suborganization: string;
  service: string;
}

export interface ServiceBackupTarget extends ServicePath {
  environment: string;
  database: string;
}

export interface BackupObject {
  object: string;
  file: string;
  manifest: string;
}

export type ServiceBackupObject = ServiceBackupTarget & BackupObject;

export type ClusterObject = BackupTarget & BackupObject;

export type ParsedObject = ClusterObject | ServiceBackupObject;

export function hasServicePath(
  object: ParsedObject,
): object is ServiceBackupObject {
  return "service" in object;
}

export function backupStamp(now: Date): string {
  return now
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replace(/:/g, "-");
}

function assertSegment(
  value: string,
  label: keyof BackupTarget | keyof ServicePath,
): void {
  if (!SEGMENT.test(value)) {
    throw new Error(
      `invalid backup name "${value}" for ${label}: use lower-case letters, digits, "-" or "_", starting with a letter or digit`,
    );
  }
}

export function backupObject(
  target: BackupTarget,
  stamp: string,
): BackupObject {
  return namedObject(target, `${stamp}.sql.age`);
}

export function openbaoSnapshotObject(
  target: BackupTarget,
  stamp: string,
): BackupObject {
  return namedObject(target, `${stamp}.snap.age`);
}

function namedObject(target: BackupTarget, file: string): BackupObject {
  for (const label of [
    "environment",
    "namespace",
    "cluster",
    "database",
  ] as const) {
    assertSegment(target[label], label);
  }
  const object = [
    target.environment,
    target.namespace,
    target.cluster,
    target.database,
    file,
  ].join("/");
  return { object, file, manifest: `${object}${MANIFEST_SUFFIX}` };
}

export function serviceBackupObject(
  target: ServiceBackupTarget,
  stamp: string,
): BackupObject {
  for (const label of [
    "organization",
    "suborganization",
    "service",
    "environment",
    "database",
  ] as const) {
    assertSegment(target[label], label);
  }
  const file = `${stamp}.sql.age`;
  const object = [
    target.organization,
    target.suborganization,
    "svc",
    target.service,
    `environment=${target.environment}`,
    `database=${target.database}`,
    `date=${stamp.slice(0, "YYYY-MM-DD".length)}`,
    file,
  ].join("/");
  return { object, file, manifest: `${object}${MANIFEST_SUFFIX}` };
}

export const LEDGER_PREFIX = "stage-ledger";

export function ledgerObject(environment: string, stamp: string): BackupObject {
  assertSegment(environment, "environment");
  const file = `${stamp}.jsonl.age`;
  const object = [environment, LEDGER_PREFIX, file].join("/");
  return { object, file, manifest: `${object}${MANIFEST_SUFFIX}` };
}

const OBJECT_FILE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.sql\.age$/;

const SNAPSHOT_FILE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.snap\.age$/;

const SERVICE_KEY =
  /^([^/]+)\/([^/]+)\/svc\/([^/]+)\/environment=([^/]+)\/database=([^/]+)\/date=(\d{4}-\d{2}-\d{2})\/([^/]+)$/;

function parseServiceObject(
  key: string,
  environment: string,
): ServiceBackupObject | undefined {
  const [, organization, suborganization, service, env, database, date, file] =
    SERVICE_KEY.exec(key) ?? [];
  if (
    file === undefined ||
    env !== environment ||
    !OBJECT_FILE.test(file) ||
    !file.startsWith(`${date}T`) ||
    ![organization, suborganization, service, database].every((segment) =>
      SEGMENT.test(segment ?? ""),
    )
  ) {
    return undefined;
  }
  return {
    organization: organization!,
    suborganization: suborganization!,
    service: service!,
    environment,
    database: database!,
    file,
    object: key,
    manifest: `${key}${MANIFEST_SUFFIX}`,
  };
}

export function parseBackupObject(
  key: string,
  environment: string,
): ParsedObject {
  const serviceObject = parseServiceObject(key, environment);
  if (serviceObject !== undefined) {
    return serviceObject;
  }
  const [env, namespace, cluster, database, file, ...rest] = key.split("/");
  if (rest.length === 0 && file !== undefined && SNAPSHOT_FILE.test(file)) {
    throw new Error(
      `"${key}" is an OpenBao snapshot, not a database backup: no database is restored from it, and nothing was read or decrypted. The restore of an OpenBao snapshot is not built yet, so pass --from a database backup key that ends in .sql.age. Its build is tracked by [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660)`,
    );
  }
  if (
    rest.length !== 0 ||
    env !== environment ||
    file === undefined ||
    !OBJECT_FILE.test(file) ||
    ![namespace, cluster, database].every((segment) =>
      SEGMENT.test(segment ?? ""),
    )
  ) {
    throw new Error(
      `"${key}" is not an object the ${environment} backup target holds; use the key the backup printed, <environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age, or for a service with its own path <organization>/<suborganization>/svc/<service>/environment=<environment>/database=<database>/date=<YYYY-MM-DD>/<UTC timestamp>.sql.age`,
    );
  }
  return {
    environment,
    namespace: namespace!,
    cluster: cluster!,
    database: database!,
    file,
    object: key,
    manifest: `${key}${MANIFEST_SUFFIX}`,
  };
}

export function parseOpenBaoSnapshotObject(
  key: string,
  environment: string,
): ClusterObject {
  const [env, namespace, cluster, database, file, ...rest] = key.split("/");
  if (
    rest.length !== 0 ||
    env !== environment ||
    database !== "raft" ||
    file === undefined ||
    !SNAPSHOT_FILE.test(file) ||
    ![namespace, cluster].every((segment) => SEGMENT.test(segment ?? ""))
  ) {
    throw new Error(
      `"${key}" is not an OpenBao snapshot the ${environment} backup target holds; use the key the snapshot job printed, <environment>/<namespace>/<cluster>/raft/<UTC timestamp>.snap.age`,
    );
  }
  return {
    environment,
    namespace: namespace!,
    cluster: cluster!,
    database,
    file,
    object: key,
    manifest: `${key}${MANIFEST_SUFFIX}`,
  };
}
