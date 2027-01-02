import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";
import * as retention from "./backup-retention.js";
import type { ObjectAdmin, ObjectReader } from "./backup-s3-admin.js";
import type { S3Credentials } from "./backup-s3.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

export interface PruneOptions {
  runner: Runner;
  admin: (credentials: S3Credentials) => ObjectAdmin & ObjectReader;
  confirm: ((question: string) => Promise<boolean>) | undefined;
  inCluster: boolean;
  signingKeys?: retention.RetentionCheck["signingKeys"];
}

export interface PruneReport {
  status: "pruned" | "nothing-to-prune";
  bucket: string;
  deleted: string[];
  reason?: string;
  unverified?: retention.UnverifiedSet[];
}

interface PlannedSelection {
  selected: string[];
  reason?: string;
  unverified?: retention.UnverifiedSet[];
  failure?: Error;
}

const PRUNE = "kore backup prune";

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
      await admin.remove(`${key}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`);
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

async function confirmDelete(
  repository: Repository,
  confirm: (question: string) => Promise<boolean>,
  target: { bucket: string; endpoint: string },
  kept: number,
  selected: readonly string[],
): Promise<void> {
  const question = `Delete ${selected.length} backup object(s) from ${target.bucket} at ${target.endpoint}, keeping the newest ${kept} per database? Type y to delete: `;
  if (!(await confirm(question))) {
    throw new Error(
      `backup prune was not confirmed; nothing was deleted; rerun kore backup prune --environment ${repository.environment.name} and type y to delete`,
    );
  }
}

async function removeSelected(
  repository: Repository,
  options: PruneOptions,
  secret: string,
  selected: readonly string[],
): Promise<void> {
  const { root, environment } = repository;
  const remover = options.admin(
    await controllerCredentials(
      options.runner,
      root,
      environment.name,
      `${secret}-delete`,
      { rerun: PRUNE },
    ),
  );
  await removeAll(remover, selected, environment.name);
}

function refusalPlan(
  error: unknown,
): { selected: string[]; failure: Error } | undefined {
  if (!(error instanceof retention.RetentionRefusedError)) {
    return undefined;
  }
  return { selected: error.selected, failure: error };
}

async function planSelection(
  listed: readonly string[],
  kept: number,
  reader: ObjectAdmin & ObjectReader,
  environment: string,
  signingKeys: retention.RetentionCheck["signingKeys"],
): Promise<PlannedSelection> {
  try {
    const plan = await retention.retentionPlan(listed, kept, {
      environment,
      signingKeys,
      read: (key) => reader.get(key),
    });
    return {
      selected: plan.selected,
      ...(plan.reason === undefined ? {} : { reason: plan.reason }),
      ...(plan.unverified.length === 0 ? {} : { unverified: plan.unverified }),
    };
  } catch (error) {
    const refused = refusalPlan(error);
    if (refused === undefined) {
      throw error;
    }
    return refused;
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
    { rerun: PRUNE },
  );
  const reader = options.admin(read);
  const listed = await listBackups(reader, environment.name);
  const kept = declared.retention.daily;
  const plan = await planSelection(
    listed,
    kept,
    reader,
    environment.name,
    options.signingKeys,
  );
  return await applyPlan(repository, options, secret, plan);
}

async function applyPlan(
  repository: Repository,
  options: PruneOptions,
  secret: string,
  plan: PlannedSelection,
): Promise<PruneReport> {
  const declared = repository.environment.backup!;
  const { target } = declared;
  const kept = declared.retention.daily;
  const { selected } = plan;
  const extra = {
    ...(plan.reason === undefined ? {} : { reason: plan.reason }),
    ...(plan.unverified === undefined ? {} : { unverified: plan.unverified }),
  };
  if (selected.length > 0) {
    await confirmDelete(repository, options.confirm!, target, kept, selected);
    await removeSelected(repository, options, secret, selected);
  }
  if (plan.failure !== undefined) {
    if (plan.failure instanceof retention.RetentionRefusedError) {
      throw new retention.RetentionRefusedError(
        `${plan.failure.message}; the prune deleted ${selected.length} key(s) of the other groups`,
        plan.failure.selected,
      );
    }
    throw plan.failure;
  }
  const status = selected.length === 0 ? "nothing-to-prune" : "pruned";
  return {
    status,
    bucket: target.bucket,
    deleted: selected,
    ...extra,
  };
}
