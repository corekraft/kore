import type { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import {
  ACCESS_KEY_ID,
  SECRET_ACCESS_KEY,
  backupJobNamespace,
  databaseBackupsFlag,
  type S3Credentials,
} from "../cluster/index.js";
import {
  featureEnabled,
  OWN_TARGET_DOCUMENT,
  OWN_TARGET_TICKET,
  type Repository,
} from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";

const keys = [ACCESS_KEY_ID, SECRET_ACCESS_KEY];
const shape = `the document must hold exactly ${keys.join(" and ")}, so nothing was applied`;

export interface BackupWriteCredentialResult {
  status: "created" | "updated";
  secret: string;
  namespace: string;
}

export async function readBackupWriteInput(
  stream: Readable & { isTTY?: boolean } = process.stdin,
): Promise<string> {
  if (stream.isTTY) {
    throw new Error(
      "kore backup write-credential reads one JSON document from stdin, and stdin is a terminal, so nothing was applied; pipe it in, as in sudo cat <file> | kore backup write-credential --environment <name>",
    );
  }
  return await text(stream);
}

export function parseBackupWriteDocument(input: string): S3Credentials {
  let document: unknown;
  try {
    document = JSON.parse(input);
  } catch {
    document = undefined;
  }
  if (
    typeof document !== "object" ||
    document === null ||
    Array.isArray(document)
  ) {
    throw new Error(`stdin is not one JSON object; ${shape}`);
  }
  const record = document as Record<string, unknown>;
  const extra = Object.keys(record).find((key) => !keys.includes(key));
  if (extra !== undefined) {
    throw new Error(`stdin holds the key ${extra}; ${shape}`);
  }
  for (const key of keys) {
    if (typeof record[key] !== "string" || record[key] === "") {
      throw new Error(`${key} on stdin is missing or empty; ${shape}`);
    }
  }
  return {
    accessKeyId: record[ACCESS_KEY_ID] as string,
    secretAccessKey: record[SECRET_ACCESS_KEY] as string,
  };
}

function nextStepForDatabase(
  environment: Repository["environment"],
  database: string,
): string {
  if (
    (environment.backup?.databaseTargets ?? []).some(
      (entry) => entry.database === database,
    )
  ) {
    return `Do not pipe this key again. Remove the entry for ${database} from backup.databaseTargets in the ${environment.name} overlay`;
  }
  if (environment.name === "vps") {
    return "Do not pipe this key again. Drop --database to write the shared target's key";
  }
  return `Do not pipe this key: ${environment.name} waits for a later change that opens it`;
}

function databaseRefusal(repository: Repository, database: string): string {
  const { environment } = repository;
  const nextStep = nextStepForDatabase(environment, database);
  return `kore backup write-credential refuses --database ${database} in ${environment.name}, so nothing was read or applied: a database with its own backup target is refused for good. ${nextStep}. ${OWN_TARGET_TICKET} names the ticket that refuses it; ${OWN_TARGET_DOCUMENT} says why`;
}

export async function writeBackupWriteCredential(
  repository: Repository,
  runner: Runner,
  readStdin: () => Promise<string> = () => readBackupWriteInput(),
  database?: string,
): Promise<BackupWriteCredentialResult> {
  const { environment } = repository;
  if (!featureEnabled(environment, databaseBackupsFlag)) {
    throw new Error(
      `database-backups is off in ${environment.name}, so nothing was read or applied; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
  if (database !== undefined) {
    throw new Error(databaseRefusal(repository, database));
  }
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare it in the ${environment.name} overlay first`,
    );
  }
  const name = declared.target.credentials.secret;
  const credentials = parseBackupWriteDocument(await readStdin());
  const namespace = backupJobNamespace;
  const target = [
    "--context",
    environment.kubeContext,
    "--namespace",
    namespace,
  ];
  const manifest = JSON.stringify({
    apiVersion: "v1",
    kind: "Secret",
    metadata: { name, namespace },
    type: "Opaque",
    stringData: {
      [ACCESS_KEY_ID]: credentials.accessKeyId,
      [SECRET_ACCESS_KEY]: credentials.secretAccessKey,
    },
  });
  const existing = await withSecretsRedacted(
    [credentials.accessKeyId, credentials.secretAccessKey],
    async () => {
      const { stdout } = await runner.run(
        "kubectl",
        [...target, "get", "secret", name, "--ignore-not-found", "-o", "name"],
        { capture: true },
      );
      await runner.run(
        "kubectl",
        [
          ...target,
          "apply",
          "--server-side",
          "--field-manager=kore-backup-credential",
          "--filename=-",
        ],
        { capture: true, input: `${manifest}\n` },
      );
      return stdout;
    },
  );
  return {
    status: existing.trim() === "" ? "created" : "updated",
    secret: name,
    namespace,
  };
}
