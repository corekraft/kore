import { expect, test, vi } from "vitest";
import {
  describeMissingFacts,
  firstValueMissing,
} from "./secrets-first-value-gate.js";
import { recordedFirstValueFacts } from "./secrets-first-value-records.js";
import { withListenerTlsFact } from "./secrets-listener-tls-fact.js";
import {
  parseRestoreDrillFile,
  restoreDrillFileRecords,
} from "./secrets-restore-drill-file.js";

const now = new Date("2026-12-30T12:00:00.000Z");
const environment = "kore-nonprod";
const currentKey = "made-up-nonprod-static-seal-1";
const drillFacts = [
  "restoreDrillPassed",
  "snapshotJobRan",
  "offBoxCopiesConfirmed",
];

function objectOf(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    environment,
    drill: "made-up-nonprod-restore-drill",
    date: "2026-12-29T12:00:00.000Z",
    snapshotId: "2026-12-29T03-00-00Z",
    sealKeyId: currentKey,
    valueSha256: "a".repeat(64),
    run: "made-up-run-link",
    ...overrides,
  };
}

function without(field: string) {
  const object: Record<string, unknown> = objectOf();
  delete object[field];
  return object;
}

function gateOver(read: () => string) {
  return withListenerTlsFact(
    recordedFirstValueFacts({
      records: restoreDrillFileRecords(read),
      currentKey: { read: async () => currentKey },
      now: () => now,
    }),
    { read: async () => true },
  );
}

const text = (object: unknown) => JSON.stringify(object);

test.each([
  ["a file that cannot be read", undefined],
  ["an empty file", ""],
  ["two restoreDrill objects", `${text(objectOf())}\n${text(objectOf())}`],
  ["a field that the schema does not know", text(objectOf({ extra: "x" }))],
  ["a missing required field", text(without("sealKeyId"))],
  ["a schema version that is not 1", text(objectOf({ schemaVersion: 2 }))],
  ["a snapshot job that is not text", text(objectOf({ snapshotJob: 7 }))],
])("refuses %s, so every drill fact is missing", async (_name, content) => {
  const read = () => {
    if (content === undefined) {
      throw new Error("made-up file is not mounted");
    }
    return content;
  };
  expect(await firstValueMissing(gateOver(read), environment)).toEqual(
    drillFacts,
  );
});

test("reads one restoreDrill object as the restore drill fact, never as the off-box copies fact", () => {
  const records = parseRestoreDrillFile(text(objectOf()));
  expect(records.map((record) => record.fact)).toEqual(["restoreDrillPassed"]);
  expect(records[0]).toEqual({
    fact: "restoreDrillPassed",
    environment,
    drill: "made-up-nonprod-restore-drill",
    date: "2026-12-29T12:00:00.000Z",
    snapshotId: "2026-12-29T03-00-00Z",
    sealKeyId: currentKey,
  });
});

test("reads the snapshot job fact only when the object names the Job of its snapshot", () => {
  const records = parseRestoreDrillFile(
    text(objectOf({ snapshotJob: "made-up-snapshot-job-1" })),
  );
  expect(records.map((record) => record.fact)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
  ]);
});

test("a perfect restoreDrill alone leaves the off-box copies fact missing, so the write is refused", async () => {
  const port = gateOver(() => text(objectOf({ snapshotJob: "made-up-job-1" })));
  const missing = await firstValueMissing(port, environment);
  expect(missing).toEqual(["offBoxCopiesConfirmed"]);
  expect(describeMissingFacts(missing)).toContain("`offBoxCopiesConfirmed`");
});

test("a snapshot made by hand, with no snapshot job, leaves the snapshot fact missing", async () => {
  expect(
    await firstValueMissing(
      gateOver(() => text(objectOf())),
      environment,
    ),
  ).toEqual(["snapshotJobRan", "offBoxCopiesConfirmed"]);
});

test("reads the file at each check, so a changed file is seen between two writes", async () => {
  const read = vi
    .fn<() => string>()
    .mockReturnValueOnce("")
    .mockReturnValueOnce(text(objectOf({ snapshotJob: "made-up-job-1" })));
  const port = gateOver(read);
  expect(await firstValueMissing(port, environment)).toEqual(drillFacts);
  expect(await firstValueMissing(port, environment)).toEqual([
    "offBoxCopiesConfirmed",
  ]);
  expect(read).toHaveBeenCalledTimes(2);
});
