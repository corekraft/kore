import { featureEnabled, type Environment } from "../config/index.js";

const SIX_CONNECTION_KEYS = [
  "database",
  "host",
  "passwordSecretRef",
  "port",
  "sslmode",
  "username",
];

const NINE_CONNECTION_KEYS = [
  "database",
  "externalHost",
  "externalPort",
  "externalSslmode",
  "host",
  "passwordSecretRef",
  "port",
  "sslmode",
  "username",
];

export function connectionSecretKeys(
  environment: Pick<Environment, "features">,
): string[] {
  return featureEnabled(environment, "database-routes")
    ? [...NINE_CONNECTION_KEYS]
    : [...SIX_CONNECTION_KEYS];
}

export interface VolumeLedger {
  readonly before: ReadonlySet<string>;
  readonly made: Set<string>;
}

export function startLedger(existing: string[]): VolumeLedger {
  return { before: new Set(existing), made: new Set() };
}

export function noteVolumes(ledger: VolumeLedger, found: string[]): void {
  for (const volume of found) {
    if (!ledger.before.has(volume)) {
      ledger.made.add(volume);
    }
  }
}

export function madeByRun(ledger: VolumeLedger): string[] {
  return [...ledger.made];
}

export async function noteRunVolumes(
  ledger: VolumeLedger,
  read: () => Promise<string[]>,
): Promise<string | undefined> {
  let found: string[];
  try {
    found = await read();
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return `The persistent volumes could not be read, so volumes this run made after the last good read stay in the cluster. Run \`kubectl get persistentvolumes\` and delete each released volume this run made. Cause: ${cause}`;
  }
  noteVolumes(ledger, found);
  return undefined;
}
