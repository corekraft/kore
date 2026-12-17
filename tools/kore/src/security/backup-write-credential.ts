import type { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import {
  ACCESS_KEY_ID,
  SECRET_ACCESS_KEY,
  backupJobNamespace,
  databaseBackupsFlag,
  type S3Credentials,
} from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";

const fieldManager = "kore-backup-credential";
const keys = [ACCESS_KEY_ID, SECRET_ACCESS_KEY] as const;
const pipeHint =
  "pipe the document in, as in sudo cat <file> | kore backup write-credential --environment <name>";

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
      `kore backup write-credential reads one JSON document from stdin, and stdin is a terminal, so nothing was read or applied; ${pipeHint}`,
    );
  }
  return await text(stream);
}

export function parseBackupWriteDocument(input: string): S3Credentials {
  if (input.trim() === "") {
    throw new Error(
      `stdin is empty, so nothing was applied; the document must hold exactly ${keys.join(" and ")}; ${pipeHint}`,
    );
  }
  let document: unknown;
  try {
    document = JSON.parse(input);
  } catch {
    throw new Error(
      `stdin is not one JSON document, so nothing was applied; the document must hold exactly ${keys.join(" and ")}; ${pipeHint}`,
    );
  }
  if (
    typeof document !== "object" ||
    document === null ||
    Array.isArray(document)
  ) {
    throw new Error(
      `stdin is not one JSON object, so nothing was applied; the document must hold exactly ${keys.join(" and ")}; ${pipeHint}`,
    );
  }
  const record = document as Record<string, unknown>;
  for (const extra of Object.keys(record).filter(
    (key) => !keys.some((known) => known === key),
  )) {
    throw new Error(
      `stdin holds the key ${extra}, which the document must not hold; keep only ${keys.join(" and ")}, so nothing was applied`,
    );
  }
  for (const key of keys) {
    if (!(key in record)) {
      throw new Error(
        `stdin has no ${key}; the document must hold exactly ${keys.join(" and ")}, so nothing was applied`,
      );
    }
    const value = record[key];
    if (typeof value !== "string" || value === "") {
      throw new Error(
        `${key} on stdin is not a non-empty string, so nothing was applied; set it to the write key`,
      );
    }
  }
  return {
    accessKeyId: record[ACCESS_KEY_ID] as string,
    secretAccessKey: record[SECRET_ACCESS_KEY] as string,
  };
}

export async function writeBackupWriteCredential(
  repository: Repository,
  runner: Runner,
  readStdin: () => Promise<string> = () => readBackupWriteInput(),
): Promise<BackupWriteCredentialResult> {
  const { environment } = repository;
  if (!featureEnabled(environment, databaseBackupsFlag)) {
    throw new Error(
      `database-backups is off in ${environment.name}; the backup write credential is applied only where that flag is on, so nothing was read or applied; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before writing its credential`,
    );
  }
  const credentials = parseBackupWriteDocument(await readStdin());
  const name = declared.target.credentials.secret;
  const namespace = backupJobNamespace;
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
  const target = [
    "--context",
    environment.kubeContext,
    "--namespace",
    namespace,
  ];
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
          `--field-manager=${fieldManager}`,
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
