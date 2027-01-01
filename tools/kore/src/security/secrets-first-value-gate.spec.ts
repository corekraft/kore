import { expect, test, vi } from "vitest";
import {
  describeMissingFacts,
  firstValueMissing,
  noFirstValueFacts,
  type FailedRead,
  type FirstValueFact,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";

const oldWriteText =
  'The first application value of this environment waits for facts that the record does not show: `snapshotJobRan` (the OpenBao snapshot job ran). No source of these facts exists yet, so this API accepts no value until one does. The sources that record these facts into this API are still to be built, and they depend on the open snapshot work: "Snapshot OpenBao daily, encrypted, to the backup target" (https://github.com/corekraft/kore/issues/1659), "Restore an OpenBao snapshot from the controller into a fresh instance" (https://github.com/corekraft/kore/issues/1660), "Capability request: an OpenBao role that only reads the Raft snapshot, for the daily snapshot job" (https://github.com/corekraft/kore/issues/2569), and "Activate database-backups and openbao-snapshots on vps after both backup drills" (https://github.com/corekraft/kore/issues/2536). The owner\'s confirmation of the off-box copies has no named source yet.';

const oldDeleteText =
  'Nothing was deleted. The first application value of this environment waits for facts that the record does not show: `snapshotJobRan` (the OpenBao snapshot job ran). Send the delete again only after these facts are recorded. No source of these facts exists yet, so this API refuses every delete until one does. The sources that record these facts into this API are still to be built, and they depend on the open snapshot work: "Snapshot OpenBao daily, encrypted, to the backup target" (https://github.com/corekraft/kore/issues/1659), "Restore an OpenBao snapshot from the controller into a fresh instance" (https://github.com/corekraft/kore/issues/1660), "Capability request: an OpenBao role that only reads the Raft snapshot, for the daily snapshot job" (https://github.com/corekraft/kore/issues/2569), and "Activate database-backups and openbao-snapshots on vps after both backup drills" (https://github.com/corekraft/kore/issues/2536). The owner\'s confirmation of the off-box copies has no named source yet.';

const drillRecordsText =
  'This API could not read the drill records, so it cannot tell whether these facts are recorded. Find the line "The read of the drill records failed" in the log of the secrets API, repair that source, then send the request again.';

const currentKeyText =
  'This API could not read the current key, so it cannot tell whether these facts are recorded. Find the line "The read of the current key failed" in the log of the secrets API, repair that source, then send the request again.';

const bothReadsText =
  'This API could not read the drill records and the current key, so it cannot tell whether these facts are recorded. Find the lines "The read of the drill records failed" and "The read of the current key failed" in the log of the secrets API, repair those sources, then send the request again.';

test("words a refused delete as nothing deleted, and keeps the write wording for a write", () => {
  const missing: FirstValueFact[] = ["snapshotJobRan"];
  expect(describeMissingFacts(missing)).toMatch(
    /^The first application value of this environment waits for facts that the record does not show: `snapshotJobRan`/,
  );
  expect(describeMissingFacts(missing, "delete")).toMatch(
    /^Nothing was deleted\. The first application value of this environment waits for facts that the record does not show: `snapshotJobRan`/,
  );
});

function portReturning(
  facts: Record<string, boolean>,
  failedReads: readonly FailedRead[] = [],
): FirstValueFactsPort {
  return {
    read: vi.fn(async () => ({ facts, failedReads })),
  };
}

test("names each fact that the record does not show, and no other", async () => {
  const port = portReturning({
    restoreDrillPassed: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port, "nonprod")).toEqual({
    missing: ["snapshotJobRan"],
    failedReads: [],
  });
});

test("names no fact when all three facts hold", async () => {
  const port = portReturning({
    restoreDrillPassed: true,
    snapshotJobRan: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port, "nonprod")).toEqual({
    missing: [],
    failedReads: [],
  });
});

test("counts a fact that the record holds as false as missing", async () => {
  const port = portReturning({
    restoreDrillPassed: false,
    snapshotJobRan: true,
    offBoxCopiesConfirmed: true,
  });
  expect(await firstValueMissing(port, "nonprod")).toEqual({
    missing: ["restoreDrillPassed"],
    failedReads: [],
  });
});

test("reports the failed reads together with the missing facts", async () => {
  const port = portReturning({}, ["drill records", "current key"]);
  expect(await firstValueMissing(port, "nonprod")).toEqual({
    missing: ["restoreDrillPassed", "snapshotJobRan", "offBoxCopiesConfirmed"],
    failedReads: ["drill records", "current key"],
  });
});

test("says that no source of a missing fact exists yet, and never asks the caller to record a fact", () => {
  const message = describeMissingFacts(["snapshotJobRan"]);
  expect(message).toContain("`snapshotJobRan`");
  expect(message).toContain("No source of these facts exists yet");
  expect(message).toContain("https://github.com/corekraft/kore/issues/1659");
  expect(message).not.toContain("Record");
});

test("keeps the old write text word for word when no read failed", () => {
  expect(describeMissingFacts(["snapshotJobRan"])).toBe(oldWriteText);
});

test("keeps the old delete text word for word when no read failed", () => {
  expect(describeMissingFacts(["snapshotJobRan"], "delete")).toBe(
    oldDeleteText,
  );
});

test.each([
  [
    "write",
    "the drill records read fails",
    ["drill records"],
    drillRecordsText,
  ],
  ["write", "the current key read fails", ["current key"], currentKeyText],
  ["write", "both reads fail", ["drill records", "current key"], bothReadsText],
  [
    "delete",
    "the drill records read fails",
    ["drill records"],
    `Nothing was deleted. ${drillRecordsText}`,
  ],
  [
    "delete",
    "the current key read fails",
    ["current key"],
    `Nothing was deleted. ${currentKeyText}`,
  ],
  [
    "delete",
    "both reads fail",
    ["drill records", "current key"],
    `Nothing was deleted. ${bothReadsText}`,
  ],
] as const)(
  "a refused %s names the failed read when %s, and drops the missing-source sentence",
  async (operation, _name, failedReads, expected) => {
    const message = describeMissingFacts(["snapshotJobRan"], operation, [
      ...failedReads,
    ]);
    expect(message).toBe(expected);
    expect(message).not.toContain("No source of these facts exists yet");
  },
);

test("the stub gives no fact, so the gate names all three facts as missing", async () => {
  expect(await firstValueMissing(noFirstValueFacts, "nonprod")).toEqual({
    missing: ["restoreDrillPassed", "snapshotJobRan", "offBoxCopiesConfirmed"],
    failedReads: [],
  });
});

test("passes the environment to the port, so it reads the facts of that environment only", async () => {
  const read = vi.fn(async () => ({ facts: {}, failedReads: [] }));
  await firstValueMissing({ read }, "local");
  expect(read).toHaveBeenCalledWith("local");
});
