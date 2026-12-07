import { featureEnabled, type Environment } from "../config/index.js";
import {
  NotBuiltError,
  databaseBackupsFlag,
  type RestorableVerdict,
} from "./backup-records.js";

export type GateName = "destroy" | "rollout" | "recover";

const gates: Record<GateName, { subject: string; ticket: number }> = {
  destroy: { subject: "kore platform destroy", ticket: 1654 },
  rollout: {
    subject: "the platform rollout gate for a database or OpenBao change",
    ticket: 1655,
  },
  recover: { subject: "kore platform up --recover", ticket: 1662 },
};

export function refuseGate(gate: GateName): never {
  const { subject, ticket } = gates[gate];
  throw new NotBuiltError(subject, databaseBackupsFlag, ticket);
}

export type FinalBackup =
  { ok: true; location: string } | { ok: false; reason: string };

export interface DestroyBackupOptions {
  environment: Pick<Environment, "features">;
  purgeData: boolean;
  retained: readonly string[];
  restorable: (database: string) => Promise<RestorableVerdict>;
  takeFinalBackup: (database: string) => Promise<FinalBackup>;
}

export interface BackedUpDatabase {
  database: string;
  location: string;
}

export type DestroyBackupOutcome =
  | { outcome: "not-gated" }
  | { outcome: "passed"; backedUp: BackedUpDatabase[] }
  | { outcome: "refused"; message: string };

export class DestroyBackupRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DestroyBackupRefusedError";
  }
}

const destroySubject = "kore platform destroy";

interface Lacking {
  database: string;
  reason: string;
}

async function lackingRestorable(
  retained: readonly string[],
  restorable: DestroyBackupOptions["restorable"],
): Promise<Lacking[]> {
  const lacking: Lacking[] = [];
  for (const database of retained) {
    const verdict = await restorable(database);
    if (!verdict.restorable) {
      lacking.push({ database, reason: verdict.reason });
    }
  }
  return lacking;
}

function lackingMessage(lacking: readonly Lacking[]): string {
  const names = lacking.map((item) => item.database).join(", ");
  const verb = lacking.length === 1 ? "has" : "have";
  const reasons = lacking
    .map((item) => `${item.database}: ${item.reason}`)
    .join("; ");
  return `${destroySubject} is refused before any removal: ${names} ${verb} no restorable backup (${reasons}). Nothing was removed. Keep the environment, and repeat the destroy once the reason given for each database no longer holds. The on-demand backup (kore data backup, #1649) is not built yet, so --purge-data, which takes its final backup through it, refuses too, with nothing removed.`;
}

async function takeFinalBackups(
  retained: readonly string[],
  takeFinalBackup: DestroyBackupOptions["takeFinalBackup"],
): Promise<DestroyBackupOutcome> {
  const backedUp: BackedUpDatabase[] = [];
  for (const database of retained) {
    const backup = await takeFinalBackup(database);
    if (!backup.ok) {
      return {
        outcome: "refused",
        message: `${destroySubject} is refused before any removal: the final backup of ${database} failed (${backup.reason}). Nothing was removed. Keep the environment, and repeat the destroy once that final backup can be taken.`,
      };
    }
    backedUp.push({ database, location: backup.location });
  }
  return { outcome: "passed", backedUp };
}

export async function destroyBackupGate(
  options: DestroyBackupOptions,
): Promise<DestroyBackupOutcome> {
  if (!featureEnabled(options.environment, databaseBackupsFlag)) {
    return { outcome: "not-gated" };
  }
  if (options.purgeData) {
    return takeFinalBackups(options.retained, options.takeFinalBackup);
  }
  const lacking = await lackingRestorable(options.retained, options.restorable);
  if (lacking.length === 0) {
    return { outcome: "passed", backedUp: [] };
  }
  return { outcome: "refused", message: lackingMessage(lacking) };
}

export async function guardDestroy(
  options: DestroyBackupOptions,
  removal: () => Promise<void>,
): Promise<DestroyBackupOutcome> {
  const outcome = await destroyBackupGate(options);
  if (outcome.outcome === "refused") {
    throw new DestroyBackupRefusedError(outcome.message);
  }
  await removal();
  return outcome;
}
