import { MANIFEST_SUFFIX } from "./export-manifest.js";

export const SEGMENT = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export interface BackupTarget {
  environment: string;
  namespace: string;
  cluster: string;
  database: string;
}

export interface BackupObject {
  object: string;
  file: string;
  manifest: string;
}

export function backupStamp(now: Date): string {
  return now
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replace(/:/g, "-");
}

function assertSegment(value: string, label: keyof BackupTarget): void {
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
  for (const label of [
    "environment",
    "namespace",
    "cluster",
    "database",
  ] as const) {
    assertSegment(target[label], label);
  }
  const file = `${stamp}.sql.age`;
  const object = [
    target.environment,
    target.namespace,
    target.cluster,
    target.database,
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

export function parseBackupObject(
  key: string,
  environment: string,
): BackupTarget & BackupObject {
  const [env, namespace, cluster, database, file, ...rest] = key.split("/");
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
      `"${key}" is not an object the ${environment} backup target holds; use the key the backup printed, <environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age`,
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
