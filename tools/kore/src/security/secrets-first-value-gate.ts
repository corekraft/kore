export {
  checkDrillValueHash,
  describeDrillValueRefusal,
  drillValueSha256,
  noDrillValueHash,
  type DrillValueHashPort,
} from "./secrets-drill-value-hash.js";
export {
  madeUpNameRefusal,
  madeUpWritePasses,
} from "./secrets-made-up-value.js";

export const drillFirstValueFacts = [
  "restoreDrillPassed",
  "snapshotJobRan",
  "offBoxCopiesConfirmed",
] as const;

export type DrillFirstValueFact = (typeof drillFirstValueFacts)[number];

export const firstValueFacts = [
  ...drillFirstValueFacts,
  "listenerSpeaksTls",
] as const;

export type FirstValueFact = (typeof firstValueFacts)[number];

export type FirstValueFacts = Partial<Record<FirstValueFact, boolean>>;

export interface FirstValueFactsPort {
  read(environment: string): Promise<FirstValueFacts>;
}

export const noFirstValueFacts: FirstValueFactsPort = {
  async read() {
    return {};
  },
};

const firstValueFactDescriptions: Record<FirstValueFact, string> = {
  restoreDrillPassed: "a restore drill of an OpenBao snapshot passed",
  snapshotJobRan: "the OpenBao snapshot job ran",
  offBoxCopiesConfirmed: "the owner confirmed the off-box copies",
  listenerSpeaksTls: "the OpenBao listener speaks TLS",
};

export async function firstValueMissing(
  port: FirstValueFactsPort,
  environment: string,
): Promise<FirstValueFact[]> {
  const facts = await port.read(environment);
  return firstValueFacts.filter((fact) => facts[fact] !== true);
}

export type RefusedOperation = "write" | "delete";

const refusedFirst: Record<RefusedOperation, string> = {
  write:
    "The first application value of this environment waits for facts that the record does not show",
  delete:
    "Nothing was deleted. The first application value of this environment waits for facts that the record does not show",
};

const refusedLast: Record<RefusedOperation, string> = {
  write:
    "No source of these facts exists yet, so this API accepts no value until one does.",
  delete:
    "Send the delete again only after these facts are recorded. No source of these facts exists yet, so this API refuses every delete until one does.",
};

export function describeMissingFacts(
  missing: readonly FirstValueFact[],
  operation: RefusedOperation = "write",
): string {
  const named = missing
    .map((fact) => `\`${fact}\` (${firstValueFactDescriptions[fact]})`)
    .join(", ");
  return `${refusedFirst[operation]}: ${named}. ${refusedLast[operation]} The sources that record these facts into this API are still to be built, and they depend on the open snapshot work: "Snapshot OpenBao daily, encrypted, to the backup target" (https://github.com/corekraft/kore/issues/1659), "Restore an OpenBao snapshot from the controller into a fresh instance" (https://github.com/corekraft/kore/issues/1660), "Capability request: an OpenBao role that only reads the Raft snapshot, for the daily snapshot job" (https://github.com/corekraft/kore/issues/2569), and "Activate database-backups and openbao-snapshots on vps after both backup drills" (https://github.com/corekraft/kore/issues/2536). The owner's confirmation of the off-box copies has no named source yet. The listener's TLS fact waits for "The OpenBao listener speaks TLS, behind a flag that is off" (https://github.com/corekraft/kore/issues/9460).`;
}
