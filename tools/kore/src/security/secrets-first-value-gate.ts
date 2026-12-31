export {
  madeUpNameRefusal,
  madeUpWritePasses,
} from "./secrets-made-up-value.js";

export const firstValueFacts = [
  "restoreDrillPassed",
  "snapshotJobRan",
  "offBoxCopiesConfirmed",
] as const;

export type FirstValueFact = (typeof firstValueFacts)[number];

export type FirstValueFacts = Partial<Record<FirstValueFact, boolean>>;

export type FailedRead = "drill records" | "current key";

export interface FirstValueFactsRead {
  facts: FirstValueFacts;
  failedReads: readonly FailedRead[];
}

export interface FirstValueFactsPort {
  read(environment: string): Promise<FirstValueFactsRead>;
}

export const noFirstValueFacts: FirstValueFactsPort = {
  async read() {
    return { facts: {}, failedReads: [] };
  },
};

const firstValueFactDescriptions: Record<FirstValueFact, string> = {
  restoreDrillPassed: "a restore drill of an OpenBao snapshot passed",
  snapshotJobRan: "the OpenBao snapshot job ran",
  offBoxCopiesConfirmed: "the owner confirmed the off-box copies",
};

export interface FirstValueMissing {
  missing: FirstValueFact[];
  failedReads: readonly FailedRead[];
}

export async function firstValueMissing(
  port: FirstValueFactsPort,
  environment: string,
): Promise<FirstValueMissing> {
  const { facts, failedReads } = await port.read(environment);
  return {
    missing: firstValueFacts.filter((fact) => facts[fact] !== true),
    failedReads,
  };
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

const failedDrillRecordsText =
  'This API could not read the drill records, so it cannot tell whether these facts are recorded. Find the line "The read of the drill records failed" in the log of the secrets API, repair that source, then send the request again.';

const failedCurrentKeyText =
  'This API could not read the current key, so it cannot tell whether these facts are recorded. Find the line "The read of the current key failed" in the log of the secrets API, repair that source, then send the request again.';

const failedBothText =
  'This API could not read the drill records and the current key, so it cannot tell whether these facts are recorded. Find the lines "The read of the drill records failed" and "The read of the current key failed" in the log of the secrets API, repair those sources, then send the request again.';

function failedReadText(failedReads: readonly FailedRead[]): string {
  if (
    failedReads.includes("drill records") &&
    failedReads.includes("current key")
  ) {
    return failedBothText;
  }
  return failedReads.includes("drill records")
    ? failedDrillRecordsText
    : failedCurrentKeyText;
}

export function describeMissingFacts(
  missing: readonly FirstValueFact[],
  operation: RefusedOperation = "write",
  failedReads: readonly FailedRead[] = [],
): string {
  if (failedReads.length > 0) {
    const prefix = operation === "delete" ? "Nothing was deleted. " : "";
    return `${prefix}${failedReadText(failedReads)}`;
  }
  const named = missing
    .map((fact) => `\`${fact}\` (${firstValueFactDescriptions[fact]})`)
    .join(", ");
  return `${refusedFirst[operation]}: ${named}. ${refusedLast[operation]} The sources that record these facts into this API are still to be built, and they depend on the open snapshot work: "Snapshot OpenBao daily, encrypted, to the backup target" (https://github.com/corekraft/kore/issues/1659), "Restore an OpenBao snapshot from the controller into a fresh instance" (https://github.com/corekraft/kore/issues/1660), "Capability request: an OpenBao role that only reads the Raft snapshot, for the daily snapshot job" (https://github.com/corekraft/kore/issues/2569), and "Activate database-backups and openbao-snapshots on vps after both backup drills" (https://github.com/corekraft/kore/issues/2536). The owner's confirmation of the off-box copies has no named source yet.`;
}
