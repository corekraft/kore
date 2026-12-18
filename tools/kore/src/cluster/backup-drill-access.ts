import { readFile as readFileFromDisk } from "node:fs/promises";
import { endpointOf, pathStyleOf, requiredValue } from "./backup-config.js";
import type { CanaryStorage } from "./backup-drill-adapters.js";

export interface DrillAccessOptions {
  env: NodeJS.ProcessEnv;
  bucket: string;
  credentialPath: string;
  log: (line: string) => void;
  readFile?: ((path: string) => Promise<string>) | undefined;
}

export interface DrillAccess {
  identity: string;
  storage: CanaryStorage;
}

interface ReadCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}

function parseCredentialFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) {
      values[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return values;
}

async function readCredentials(
  path: string,
  readFile: (path: string) => Promise<string>,
  log: (line: string) => void,
): Promise<ReadCredentials> {
  let text: string;
  try {
    text = await readFile(path);
  } catch (error) {
    log("credential present: no");
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    throw new Error(
      `the drill S3 read credential file ${path} could not be read (${code}): check that the file exists and holds the read identity; nothing was read`,
      { cause: error },
    );
  }
  const values = parseCredentialFile(text);
  const accessKeyId = values["AWS_ACCESS_KEY_ID"];
  const secretAccessKey = values["AWS_SECRET_ACCESS_KEY"];
  if (!accessKeyId || !secretAccessKey) {
    log("credential present: no");
    const missing = [
      ...(accessKeyId ? [] : ["AWS_ACCESS_KEY_ID"]),
      ...(secretAccessKey ? [] : ["AWS_SECRET_ACCESS_KEY"]),
    ];
    throw new Error(
      `the drill S3 read credential file ${path} has no value for ${missing.join(", ")}: add those keys to the file; no value was read or printed, and nothing was read from the canary`,
    );
  }
  log("credential present: yes");
  return { accessKeyId, secretAccessKey };
}

export async function drillAccessOf(
  options: DrillAccessOptions,
): Promise<DrillAccess> {
  const { env, log } = options;
  const identity = requiredValue(
    env,
    "KORE_DRILL_IDENTITY_PATH",
    "set the path of the drill-only identity file on kore-agents",
  );
  const credentials = await readCredentials(
    options.credentialPath,
    options.readFile ?? ((path) => readFileFromDisk(path, "utf8")),
    log,
  );
  const storage: CanaryStorage = {
    target: {
      endpoint: endpointOf(
        requiredValue(
          env,
          "KORE_BACKUP_ENDPOINT",
          "set the target's endpoint origin, for example https://s3.example.com",
        ),
      ),
      bucket: options.bucket,
      region: requiredValue(
        env,
        "KORE_BACKUP_REGION",
        "set the target's region",
      ),
      pathStyle: pathStyleOf(env["KORE_BACKUP_PATH_STYLE"]),
    },
    credentials,
  };
  return { identity, storage };
}
