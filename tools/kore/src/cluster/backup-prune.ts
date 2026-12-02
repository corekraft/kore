import { join } from "node:path";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { credentialFromDocument } from "./backup-credentials.js";
import { DAILY_RETENTION, prunableBackups } from "./backup-retention.js";
import type { ObjectAdmin } from "./backup-s3-admin.js";
import type { S3Credentials } from "./backup-s3.js";
import { MANIFEST_SUFFIX } from "./export-manifest.js";

export interface PruneOptions {
  runner: Runner;
  admin: (credentials: S3Credentials) => ObjectAdmin;
  confirm: ((question: string) => Promise<boolean>) | undefined;
  inCluster: boolean;
}

export interface PruneReport {
  status: "pruned" | "nothing-to-prune";
  bucket: string;
  deleted: string[];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function controllerDocument(
  root: string,
  environment: string,
  name: string,
): string {
  return join(
    root,
    "infra/environments",
    environment,
    "controller-secrets",
    `${name}.enc.yaml`,
  );
}

async function controllerCredentials(
  runner: Runner,
  root: string,
  environment: string,
  name: string,
): Promise<S3Credentials> {
  const path = controllerDocument(root, environment, name);
  let text: string;
  try {
    text = (
      await runner.run("sops", ["--decrypt", "--output-type", "json", path], {
        capture: true,
      })
    ).stdout;
  } catch (error) {
    throw new Error(
      `could not decrypt ${path}: ${errorText(error)}; check that SOPS_AGE_KEY_FILE holds this environment's age identity and that the document exists, then rerun kore backup prune`,
    );
  }
  return credentialFromDocument(text, name, path).credentials;
}

async function listBackups(
  admin: ObjectAdmin,
  environment: string,
): Promise<string[]> {
  try {
    return await admin.list(`${environment}/`);
  } catch (error) {
    throw new Error(
      `${errorText(error)}; then rerun kore backup prune --environment ${environment}`,
    );
  }
}

async function removeAll(
  admin: ObjectAdmin,
  keys: readonly string[],
  environment: string,
): Promise<void> {
  for (const [done, key] of keys.entries()) {
    try {
      await admin.remove(`${key}${MANIFEST_SUFFIX}`);
      await admin.remove(key);
    } catch (error) {
      const progress =
        done === 0
          ? "no backup was pruned before this"
          : `${done} of ${keys.length} backups were pruned before this; rerun kore backup prune --environment ${environment} to finish`;
      throw new Error(`${errorText(error)}; ${progress}`);
    }
  }
}

export async function pruneBackups(
  repository: Repository,
  options: PruneOptions,
): Promise<PruneReport> {
  const { environment, root } = repository;
  const declared = environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${environment.name}, so there is nothing to prune; declare backup.target in the ${environment.name} overlay (ADR 0155)`,
    );
  }
  if (!featureEnabled(environment, "database-backups")) {
    throw new Error(
      `database-backups is off in ${environment.name}; backup prune runs only where that flag is on, so nothing was read or deleted; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
    );
  }
  if (options.inCluster) {
    throw new Error(
      "backup prune never runs from a job or a pod; run it from the controller's terminal, where the delete credential is held (ADR 0155)",
    );
  }
  if (options.confirm === undefined) {
    throw new Error(
      "backup prune needs a terminal to ask for consent; run it in a terminal, nothing was deleted",
    );
  }
  const { target } = declared;
  const secret = target.credentials.secret;
  const read = await controllerCredentials(
    options.runner,
    root,
    environment.name,
    `${secret}-read`,
  );
  const listed = await listBackups(options.admin(read), environment.name);
  const selected = prunableBackups(listed);
  if (selected.length === 0) {
    return { status: "nothing-to-prune", bucket: target.bucket, deleted: [] };
  }
  const question = `Delete ${selected.length} backup object(s) from ${target.bucket} at ${target.endpoint}, keeping the newest ${DAILY_RETENTION} per database? Type y to delete: `;
  if (!(await options.confirm(question))) {
    throw new Error(
      `backup prune was not confirmed; nothing was deleted; rerun kore backup prune --environment ${environment.name} and type y to delete`,
    );
  }
  const remover = options.admin(
    await controllerCredentials(
      options.runner,
      root,
      environment.name,
      `${secret}-delete`,
    ),
  );
  await removeAll(remover, selected, environment.name);
  return { status: "pruned", bucket: target.bucket, deleted: selected };
}
