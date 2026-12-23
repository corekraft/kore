import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ACCESS_KEY_ID, SECRET_ACCESS_KEY } from "./backup-credentials.js";
import type { ServicePath } from "./backup-layout.js";
import type { S3Credentials, S3Target } from "./backup-s3.js";

export interface OwnTarget {
  bucket: string;
  credentialSecret: string;
  servicePath: ServicePath;
}

const ownTargetFields = ["bucket", "credentialSecret", "servicePath"] as const;

function fieldOf(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, name)
    : undefined;
}

function servicePathOf(value: unknown, index: number): ServicePath {
  const part = (name: keyof ServicePath): string => {
    const text = fieldOf(value, name);
    if (typeof text !== "string" || text === "") {
      throw new Error(
        `--databases entry ${index} has a servicePath with no ${name}: set organization, suborganization and service`,
      );
    }
    return text;
  };
  return {
    organization: part("organization"),
    suborganization: part("suborganization"),
    service: part("service"),
  };
}

export function ownTargetOf(
  entry: unknown,
  index: number,
): OwnTarget | undefined {
  if (ownTargetFields.every((name) => fieldOf(entry, name) === undefined)) {
    return undefined;
  }
  const missing = (name: (typeof ownTargetFields)[number]): Error =>
    new Error(
      `--databases entry ${index} has its own target with no ${name}: set bucket, credentialSecret and servicePath together, or remove all three to use the shared bucket`,
    );
  const text = (name: "bucket" | "credentialSecret"): string => {
    const value = fieldOf(entry, name);
    if (typeof value !== "string" || value === "") {
      throw missing(name);
    }
    return value;
  };
  const path = fieldOf(entry, "servicePath");
  const own = {
    bucket: text("bucket"),
    credentialSecret: text("credentialSecret"),
  };
  if (path === undefined) {
    throw missing("servicePath");
  }
  return { ...own, servicePath: servicePathOf(path, index) };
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
  shared: S3Target,
  cluster: string,
  own: OwnTarget,
  credentialsDir: string | undefined,
): Promise<{ target: S3Target; credentials: S3Credentials }> {
  if (!credentialsDir) {
    throw new Error(
      `--credentials-dir is required for ${cluster}, which has its own bucket ${own.bucket}: apply the platform config that mounts the Secret ${own.credentialSecret}`,
    );
  }
  return {
    target: { ...shared, bucket: own.bucket },
    credentials: {
      accessKeyId: await readKey(credentialsDir, cluster, own, ACCESS_KEY_ID),
      secretAccessKey: await readKey(
        credentialsDir,
        cluster,
        own,
        SECRET_ACCESS_KEY,
      ),
    },
  };
}
