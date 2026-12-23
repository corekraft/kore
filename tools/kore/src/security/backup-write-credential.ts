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
  databaseTargetErrors,
  featureEnabled,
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

function secretOf(
  environment: string,
  declared: NonNullable<Repository["environment"]["backup"]>,
  database: string | undefined,
): string {
  if (database === undefined) {
    return declared.target.credentials.secret;
  }
  const own = declared.databaseTargets?.find(
    (entry) => entry.database === database,
  );
  if (own === undefined) {
    throw new Error(
      `backup.databaseTargets in the ${environment} overlay names no ${database}, so nothing was read or applied; declare its bucket and Secret there first, or drop --database to write the credential of the shared target`,
    );
  }
  const errors = databaseTargetErrors(declared);
  if (errors.length > 0) {
    throw new Error(
      `the ${environment} overlay is refused, so nothing was read or applied: ${errors.join("; ")}`,
    );
  }
  return own.credentials.secret;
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
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare it in the ${environment.name} overlay first`,
    );
  }
  const name = secretOf(environment.name, declared, database);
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
