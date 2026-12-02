import { MANIFEST_SUFFIX } from "./export-manifest.js";

const SEGMENT = /^[a-z0-9][a-z0-9_-]{0,62}$/;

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
