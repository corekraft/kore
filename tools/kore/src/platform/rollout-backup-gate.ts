import { readFile } from "node:fs/promises";
import { featureEnabled, type Environment } from "../config/index.js";

export type ChangeSource =
  "cloudnative-pg" | "postgresql-composition" | "openbao" | "k3s";

const changeSources: readonly ChangeSource[] = [
  "cloudnative-pg",
  "postgresql-composition",
  "openbao",
  "k3s",
];

const sourceNames: Record<ChangeSource, string> = {
  "cloudnative-pg": "CloudNativePG",
  "postgresql-composition": "the PostgreSQL composition",
  openbao: "OpenBao",
  k3s: "the k3s version",
};

export const openbaoSnapshotSubject = "openbao-snapshot";

export interface ReleaseFiles {
  platformChartsLock: string | undefined;
  catalogVersions: string | undefined;
  openbaoValues: string | undefined;
  openbaoMirrorValues: string | undefined;
  k3sDefaults: string | undefined;
}

export type ReleasePins = Record<ChangeSource, string | undefined>;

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

function parseJson(text: string | undefined): unknown {
  if (text === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function member(node: unknown, key: string): unknown {
  if (typeof node !== "object" || node === null) {
    return undefined;
  }
  return new Map(Object.entries(node)).get(key);
}

function pick(document: unknown, path: readonly string[]): string | undefined {
  const value = path.reduce<unknown>(member, document);
  return typeof value === "string" ? value : undefined;
}

export function releasePins(files: ReleaseFiles): ReleasePins {
  const lock = parseJson(files.platformChartsLock);
  const versions = parseJson(files.catalogVersions);
  const chart = pick(versions, ["components", "openbao"]);
  const image = pick(versions, ["images", "openbao"]);
  const values = pick(parseJson(files.openbaoValues), [
    "server",
    "image",
    "tag",
  ]);
  const mirror = pick(parseJson(files.openbaoMirrorValues), [
    "server",
    "image",
    "tag",
  ]);
  const k3sMatch =
    files.k3sDefaults === undefined
      ? undefined
      : /^k3s_version:\s*(\S+)\s*$/m.exec(files.k3sDefaults);
  return {
    "cloudnative-pg": pick(versions, ["components", "cloudnative-pg"]),
    "postgresql-composition": pick(lock, [
      "entries",
      "kore-postgresql-api",
      "version",
    ]),
    openbao:
      chart === undefined ||
      image === undefined ||
      values === undefined ||
      mirror === undefined
        ? undefined
        : JSON.stringify([chart, image, values, mirror]),
    k3s: k3sMatch?.[1],
  };
}

export function changedSources(
  before: ReleasePins | undefined,
  after: ReleasePins,
): ChangeSource[] {
  return changeSources.filter((source) => {
    const was = before?.[source];
    const now = after[source];
    return was === undefined || now === undefined || was !== now;
  });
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

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return undefined;
  }
}

export async function readReleaseFiles(
  paths: Record<keyof ReleaseFiles, string>,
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
