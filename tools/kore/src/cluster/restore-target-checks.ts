import { featureEnabled, type Repository } from "../config/index.js";
import {
  parseBackupObject,
  hasServicePath,
  SEGMENT,
  type ParsedObject,
} from "./backup-layout.js";
import type { BackupManifest } from "./backup-manifest.js";

const RESTORE = "kore data restore";

type BackupDeclaration = NonNullable<Repository["environment"]["backup"]>;

type BackupTargetDeclaration = BackupDeclaration["target"];

export interface TargetRestoreOptions {
  from: string;
  into?: string | undefined;
  identity?: string | undefined;
  overwriteData: boolean;
  yes: boolean;
  inCluster: boolean;
  env?: NodeJS.ProcessEnv;
}

export interface CheckedRestore {
  object: ParsedObject;
  identity: string;
  target: BackupTargetDeclaration;
}

export function checkTargetRestore(
  repository: Repository,
  options: TargetRestoreOptions,
): CheckedRestore {
  const { environment } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}, so there is no backup to restore; declare backup.target in the ${environment.name} overlay (ADR 0155)`,
    );
  }
  if (!featureEnabled(environment, "database-backups")) {
    throw new Error(
      `database-backups is off in ${environment.name}; restore from the backup target runs only where that flag is on, so nothing was read, decrypted or written (ADR 0155)`,
    );
  }
  if (options.inCluster) {
    throw new Error(
      `${RESTORE} from the backup target never runs from a job or a pod; run it from the controller's terminal, where the read credential is held (ADR 0155)`,
    );
  }
  const object = parseBackupObject(options.from, environment.name);
  if (options.into !== undefined && !SEGMENT.test(options.into)) {
    throw new Error(
      `--into "${options.into}" is not a database name: use lower-case letters, digits, "-" or "_", starting with a letter or digit`,
    );
  }
  if (
    options.into !== undefined &&
    !hasServicePath(object) &&
    options.into === object.database
  ) {
    throw new Error(
      `--into "${options.into}" names the live database ${object.database}, which CloudNativePG owns: pass a different scratch name, or drop --into to restore into ${object.database} itself; nothing was read, decrypted or written`,
    );
  }
  if (options.overwriteData && !options.yes) {
    throw new Error(
      "--overwrite-data replaces the existing database and requires --yes",
    );
  }
  const identity =
    options.identity ?? (options.env ?? process.env)["SOPS_AGE_KEY_FILE"];
  if (!identity) {
    throw new Error(
      "restore needs your age identity: pass --identity <path to your age key file> or set SOPS_AGE_KEY_FILE; Kore passes the path to age and never reads the key",
    );
  }
  return { object, identity, target: targetOf(environment, declared, object) };
}

function targetOf(
  environment: Repository["environment"],
  declared: BackupDeclaration,
  object: ParsedObject,
): BackupTargetDeclaration {
  if (!hasServicePath(object)) {
    return declared.target;
  }
  const { organization, suborganization, service, database } = object;
  const own = declared.databaseTargets?.find(
    (entry) =>
      entry.database === database &&
      entry.servicePath.organization === organization &&
      entry.servicePath.suborganization === suborganization &&
      entry.servicePath.service === service,
  );
  if (own === undefined) {
    throw new Error(
      `no backup.databaseTargets entry in the ${environment.name} overlay names ${database} under ${organization}/${suborganization}/svc/${service}, so its bucket is unknown; declare the entry that the backup was made with, then rerun ${RESTORE}; nothing was read, decrypted or written`,
    );
  }
  return {
    ...declared.target,
    bucket: own.bucket,
    credentials: own.credentials,
  };
}

function sameDatabase(
  contents: BackupManifest["contents"],
  object: ParsedObject,
): boolean {
  if (hasServicePath(object)) {
    return contents.cluster === object.database;
  }
  return (
    contents.namespace === object.namespace &&
    contents.cluster === object.cluster &&
    contents.database === object.database
  );
}

export function assertManifestDescribes(
  manifest: BackupManifest,
  object: ParsedObject,
): void {
  const { contents } = manifest;
  if (
    manifest.environment !== object.environment ||
    manifest.artifact.file !== object.file ||
    !sameDatabase(contents, object)
  ) {
    throw new Error(
      `the manifest at ${object.manifest} does not describe ${object.object}; nothing was decrypted. Pass the object key of a backup whose manifest matches it: the backup job writes each manifest beside its object under the same name`,
    );
  }
}
