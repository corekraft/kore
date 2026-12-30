import { expect, test, vi } from "vitest";
import {
  drillFirstValueFacts,
  firstValueMissing,
} from "./secrets-first-value-gate.js";
import { withListenerTlsFact } from "./secrets-listener-tls-fact.js";
import {
  recordedFirstValueFacts,
  type CurrentKeyIdPort,
  type DrillRecord,
  type DrillRecordsPort,
} from "./secrets-first-value-records.js";

const now = new Date("2026-12-30T12:00:00.000Z");
const day = 24 * 60 * 60 * 1000;
const environment = "kore-nonprod";
const currentKey = "made-up-nonprod-static-seal-1";

function recordOf(overrides: Partial<DrillRecord> = {}): DrillRecord {
  return {
    fact: "restoreDrillPassed",
    environment,
    drill: "made-up-nonprod-restore-drill",
    date: new Date(now.getTime() - day).toISOString(),
    snapshotId: "2026-12-29T03-00-00Z",
    sealKeyId: currentKey,
    ...overrides,
  };
}

function recordsForAllFacts(
  overrides: Partial<DrillRecord> = {},
): DrillRecord[] {
  return drillFirstValueFacts.map((fact) => recordOf({ fact, ...overrides }));
}

function gateWith(
  records: DrillRecord[],
  store: { currentKey: string | undefined } = { currentKey },
) {
  const recordsPort: DrillRecordsPort = { read: vi.fn(async () => records) };
  const keyPort: CurrentKeyIdPort = {
    read: vi.fn(async () => store.currentKey),
  };
  return withListenerTlsFact(
    recordedFirstValueFacts({
      records: recordsPort,
      currentKey: keyPort,
      now: () => now,
    }),
    { read: async () => true },
  );
}

test("refuses the first value of an environment when no drill record holds any fact", async () => {
  const port = gateWith([]);
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("refuses a record whose seal key id is not the current key id of its own store", async () => {
  const port = gateWith(
    recordsForAllFacts({ sealKeyId: "made-up-retired-static-seal-0" }),
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("refuses every record when the store names no current key id", async () => {
  const port = gateWith(recordsForAllFacts(), { currentKey: undefined });
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("refuses a record older than 30 days, and accepts one exactly 30 days old", async () => {
  const tooOld = gateWith(
    recordsForAllFacts({
      date: new Date(now.getTime() - 31 * day).toISOString(),
    }),
  );
  expect(await firstValueMissing(tooOld, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
  const exactly30 = gateWith(
    recordsForAllFacts({
      date: new Date(now.getTime() - 30 * day).toISOString(),
    }),
  );
  expect(await firstValueMissing(exactly30, environment)).toEqual([]);
});

test("refuses a record whose snapshot id is not a snapshot timestamp", async () => {
  const port = gateWith(recordsForAllFacts({ snapshotId: "latest" }));
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("refuses a record of another environment, so its fact is missing here", async () => {
  const port = gateWith(recordsForAllFacts({ environment: "kore-local" }));
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("names no fact missing when each fact has a fresh record that fits its environment and key", async () => {
  const port = gateWith(recordsForAllFacts());
  expect(await firstValueMissing(port, environment)).toEqual([]);
});
