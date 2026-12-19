import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled, type Repository } from "../config/index.js";
import {
  credentialFromDocument,
  type CredentialDocument,
  type S3Credentials,
} from "../cluster/index.js";
import { withSecretsRedacted } from "../images/index.js";
import type { Runner } from "../runtime/index.js";

const checksumAnnotation = "platform.kore.dev/document-sha256";

export interface AppliedBackupCredential {
  secret: string;
  namespace: string;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function credentialDocumentPath(
  root: string,
  environment: string,
  name: string,
): string {
  return join(
    root,
    "infra/environments",
    environment,
    "secrets",
    `${name}.enc.yaml`,
  );
}

async function readCredential(
  path: string,
  name: string,
  runner: Runner,
  rerun: string,
): Promise<{ checksum: string; document: CredentialDocument }> {
  let encrypted: Buffer;
  try {
    encrypted = await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `no credential document at ${path}; create it with sops as a Secret named ${name}, with stringData.AWS_ACCESS_KEY_ID and stringData.AWS_SECRET_ACCESS_KEY, then rerun ${rerun}`,
      );
    }
    throw error;
  }
  let text: string;
  try {
    text = (
      await runner.run("sops", ["--decrypt", "--output-type", "json", path], {
        capture: true,
      })
    ).stdout;
  } catch (error) {
    throw new Error(
      `could not decrypt ${path}: ${errorText(error)}; check that SOPS_AGE_KEY_FILE holds this environment's age identity, then rerun ${rerun}`,
    );
  }
  return {
    checksum: createHash("sha256").update(encrypted).digest("hex"),
    document: credentialFromDocument(text, name, path),
  };
}

export async function applyBackupCredential(
  repository: Repository,
  runner: Runner,
): Promise<AppliedBackupCredential | undefined> {
  const { environment, root } = repository;
  if (!featureEnabled(environment, "database-backups")) {
    return undefined;
  }
  if (environment.backup === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before applying its credential (ADR 0155)`,
    );
  }
  const name = environment.backup.target.credentials.secret;
  const path = credentialDocumentPath(root, environment.name, name);
  const { checksum, document } = await readCredential(
    path,
    name,
    runner,
    "kore secrets backup",
  );
  const { namespace, credentials } = document;
  if (namespace === undefined) {
    throw new Error(
      `${path} names no namespace; set metadata.namespace with sops, then rerun kore secrets backup`,
    );
  }
  const secret = {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name,
      namespace,
      annotations: { [checksumAnnotation]: checksum },
    },
    type: "Opaque",
    stringData: {
      AWS_ACCESS_KEY_ID: credentials.accessKeyId,
      AWS_SECRET_ACCESS_KEY: credentials.secretAccessKey,
    },
  };
  await withSecretsRedacted(
    [credentials.accessKeyId, credentials.secretAccessKey],
    async () =>
      await runner.run(
        "kubectl",
        [
          "--context",
          environment.kubeContext,
          "--namespace",
          namespace,
          "apply",
          "--server-side",
          "--field-manager=kore-backup",
          "--filename=-",
        ],
        { capture: true, input: `${JSON.stringify(secret)}\n` },
      ),
  );
  return { secret: name, namespace };
}

export async function absentBackupWriteCredential(
  repository: Repository,
): Promise<string | undefined> {
  const { environment, root } = repository;
  const name = environment.backup?.target.credentials.secret;
  if (name === undefined) {
    return undefined;
  }
  const path = credentialDocumentPath(root, environment.name, name);
  try {
    await access(path);
    return undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return path;
    }
    throw error;
  }
}

export async function backupWriteCredentials(
  repository: Repository,
  runner: Runner,
): Promise<S3Credentials> {
  const { environment, root } = repository;
  if (environment.backup === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}; declare backup.target in the ${environment.name} overlay before reading its write-only credential`,
    );
  }
  const name = environment.backup.target.credentials.secret;
  const path = credentialDocumentPath(root, environment.name, name);
  const { document } = await readCredential(
    path,
    name,
    runner,
    `cat <ledger file> | kore backup ledger-copy --environment ${environment.name}`,
  );
  return document.credentials;
}
