import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ACCESS_KEY_ID, SECRET_ACCESS_KEY } from "./backup-credentials.js";
import type { OwnTarget } from "./backup-database-target.js";
import type { BackupTargetKind } from "./backup-manifest.js";
import type { S3Credentials, S3Target } from "./backup-s3.js";

export interface BackupConfig {
  target: S3Target;
  credentials: S3Credentials;
  kind: BackupTargetKind;
}

export function requiredValue(
  env: NodeJS.ProcessEnv,
  name: string,
  hint: string,
): string {
  const value = env[name];
  if (!value) {
    throw new Error(`${name} is not set; ${hint}`);
  }
  return value;
}

export function endpointOf(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    throw new Error(`KORE_BACKUP_ENDPOINT is not a URL: "${value}"`);
  }
}

export function pathStyleOf(value: string | undefined): boolean {
  if (value !== "true" && value !== "false") {
    throw new Error('KORE_BACKUP_PATH_STYLE must be "true" or "false"');
  }
  return value === "true";
}

function kindOf(value: string): BackupTargetKind {
  if (value !== "interim" && value !== "off-host") {
    throw new Error(
      `KORE_BACKUP_KIND must be interim or off-host, not "${value}"`,
    );
  }
  return value;
}

export function backupConfigFromEnv(env: NodeJS.ProcessEnv): BackupConfig {
  const sessionToken = env["AWS_SESSION_TOKEN"];
  return {
    target: {
      endpoint: endpointOf(
        requiredValue(
          env,
          "KORE_BACKUP_ENDPOINT",
          "set the target's endpoint origin, for example https://s3.example.com",
        ),
      ),
      bucket: requiredValue(
        env,
        "KORE_BACKUP_BUCKET",
        "set the bucket the backups are written to",
      ),
      region: requiredValue(
        env,
        "KORE_BACKUP_REGION",
        "set the target's region",
      ),
      pathStyle: pathStyleOf(env["KORE_BACKUP_PATH_STYLE"]),
    },
    credentials: {
      accessKeyId: requiredValue(
        env,
        "AWS_ACCESS_KEY_ID",
        "the job needs its write-only credential from its secret",
      ),
      secretAccessKey: requiredValue(
        env,
        "AWS_SECRET_ACCESS_KEY",
        "the job needs its write-only credential from its secret",
      ),
      ...(sessionToken ? { sessionToken } : {}),
    },
    kind: kindOf(
      requiredValue(
        env,
        "KORE_BACKUP_KIND",
        "set interim or off-host, the kind every report names",
      ),
    ),
  };
}

async function readKey(
  directory: string,
  cluster: string,
  own: OwnTarget,
  key: string,
): Promise<string> {
  const path = join(directory, cluster, key);
  let value = "";
  let cause = "the file is empty";
  try {
    value = await readFile(path, "utf8");
  } catch (error) {
    cause = (error as NodeJS.ErrnoException).code ?? "unknown error";
  }
  if (value === "") {
    throw new Error(
      `${cluster} has no ${key} at ${path} (${cause}): its bucket ${own.bucket} needs the key ${key} in the Secret ${own.credentialSecret} of the backup namespace. Nothing of ${cluster} was dumped or stored, and its backup never goes to the shared bucket`,
    );
  }
  return value;
}

export async function databaseStoreConfig(
  shared: Pick<BackupConfig, "target" | "credentials">,
  database: { cluster: string; ownTarget?: OwnTarget | undefined },
  credentialsDir: string | undefined,
): Promise<{ target: S3Target; credentials: S3Credentials }> {
  const { cluster, ownTarget: own } = database;
  if (own === undefined) {
    return { target: shared.target, credentials: shared.credentials };
  }
  if (!credentialsDir) {
    throw new Error(
      `--credentials-dir is required for ${cluster}, which has its own bucket ${own.bucket}: apply the platform config that mounts the Secret ${own.credentialSecret}`,
    );
  }
  const read = (key: string) => readKey(credentialsDir, cluster, own, key);
  return {
    target: { ...shared.target, bucket: own.bucket },
    credentials: {
      accessKeyId: await read(ACCESS_KEY_ID),
      secretAccessKey: await read(SECRET_ACCESS_KEY),
    },
  };
}
