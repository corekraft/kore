import { readFile } from "node:fs/promises";
import { featureEnabled, type Environment } from "../config/index.js";
import {
  changedSources,
  releasePins,
  type ChangeSource,
  type ReleaseFiles,
} from "./rollout-backup-gate-pins.js";

const sourceNames: Record<ChangeSource, string> = {
  "cloudnative-pg": "CloudNativePG",
  "postgresql-composition": "the PostgreSQL composition",
  openbao: "OpenBao",
  k3s: "the k3s version",
};

export const openbaoSnapshotSubject = "openbao-snapshot";

export interface RestorableCheck {
  restorable: boolean;
  reason?: string;
}

export type OnDemandBackup = { ok: true } | { ok: false; reason: string };

export interface RolloutBackupOptions {
  environment: Pick<Environment, "features">;
  before: ReleaseFiles | undefined;
  after: ReleaseFiles;
  databases: readonly string[];
  restorable: (subject: string) => RestorableCheck;
  takeOnDemandBackup: (subject: string) => Promise<OnDemandBackup>;
}

export type RolloutBackupOutcome =
  | { outcome: "not-gated" }
  | { outcome: "unchanged" }
  | { outcome: "passed"; changed: ChangeSource[]; backedUp: string[] }
  | { outcome: "refused"; changed: ChangeSource[]; message: string };

export class RolloutBackupRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RolloutBackupRefusedError";
  }
}

function describeChanged(changed: readonly ChangeSource[]): string {
  return changed.map((source) => sourceNames[source]).join(", ");
}

function refusalMessage(
  changed: readonly ChangeSource[],
  subject: string,
  verdict: RestorableCheck,
  backup: { reason: string },
): string {
  const why = verdict.reason === undefined ? "" : ` (${verdict.reason})`;
  return `the rollout is refused before any cluster change: ${describeChanged(changed)} changed, and ${subject} has no restorable backup${why}; its on-demand backup failed: ${backup.reason}. Fix that backup, then rerun the rollout.`;
}

export async function rolloutBackupGate(
  options: RolloutBackupOptions,
): Promise<RolloutBackupOutcome> {
  if (!featureEnabled(options.environment, "database-backups")) {
    return { outcome: "not-gated" };
  }
  const changed = changedSources(
    options.before === undefined ? undefined : releasePins(options.before),
    releasePins(options.after),
  );
  if (changed.length === 0) {
    return { outcome: "unchanged" };
  }
  const backedUp: string[] = [];
  for (const subject of [...options.databases, openbaoSnapshotSubject]) {
    const verdict = options.restorable(subject);
    if (verdict.restorable) {
      continue;
    }
    const backup = await options.takeOnDemandBackup(subject);
    if (!backup.ok) {
      return {
        outcome: "refused",
        changed,
        message: refusalMessage(changed, subject, verdict, backup),
      };
    }
    backedUp.push(subject);
  }
  return { outcome: "passed", changed, backedUp };
}

export async function guardRollout(
  options: RolloutBackupOptions,
  apply: () => Promise<void>,
): Promise<RolloutBackupOutcome> {
  const outcome = await rolloutBackupGate(options);
  if (outcome.outcome === "refused") {
    throw new RolloutBackupRefusedError(outcome.message);
  }
  await apply();
  return outcome;
}

const missingOrUnreadable: readonly string[] = ["ENOENT", "EACCES", "EISDIR"];

function isMissingOrUnreadable(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    missingOrUnreadable.includes(error.code)
  );
}

async function readText(path: string | undefined): Promise<string | undefined> {
  if (path === undefined) {
    return undefined;
  }
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissingOrUnreadable(error)) {
      return undefined;
    }
    throw error;
  }
}

export async function readReleaseFiles(
  paths: Record<keyof ReleaseFiles, string | undefined>,
): Promise<ReleaseFiles> {
  const [
    platformChartsLock,
    catalogVersions,
    openbaoValues,
    openbaoMirrorValues,
    k3sDefaults,
  ] = await Promise.all([
    readText(paths.platformChartsLock),
    readText(paths.catalogVersions),
    readText(paths.openbaoValues),
    readText(paths.openbaoMirrorValues),
    readText(paths.k3sDefaults),
  ]);
  return {
    platformChartsLock,
    catalogVersions,
    openbaoValues,
    openbaoMirrorValues,
    k3sDefaults,
  };
}
