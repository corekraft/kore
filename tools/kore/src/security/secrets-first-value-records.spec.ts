import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";
import {
  firstValueFacts,
  firstValueMissing,
} from "./secrets-first-value-gate.js";
import {
  recordedFirstValueFacts,
  type CurrentKeyIdPort,
  type DrillRecord,
  type DrillRecordsPort,
} from "./secrets-first-value-records.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";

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
    passed: true,
    ...overrides,
  };
}

function recordsForAllFacts(
  overrides: Partial<DrillRecord> = {},
): DrillRecord[] {
  return firstValueFacts.map((fact) => recordOf({ fact, ...overrides }));
}

function recordsWithout(
  field: "environment" | "snapshotId" | "sealKeyId",
): DrillRecord[] {
  return recordsForAllFacts().map((record) => {
    const missing: Partial<DrillRecord> = { ...record };
    delete missing[field];
    return missing as DrillRecord;
  });
}

function gateWith(
  records: DrillRecord[],
  store: { currentKey: string | undefined } = { currentKey },
) {
  const recordsPort: DrillRecordsPort = { read: vi.fn(async () => records) };
  const keyPort: CurrentKeyIdPort = {
    read: vi.fn(async () => store.currentKey),
  };
  return recordedFirstValueFacts({
    records: recordsPort,
    currentKey: keyPort,
    now: () => now,
  });
}

async function expectMissing(records: DrillRecord[]): Promise<void> {
  expect(await firstValueMissing(gateWith(records), environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
}

test("refuses the first value of an environment when no drill record holds any fact", async () => {
  const port = gateWith([]);
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("reads a complete record that names the fact, the environment, the drill, the date, the snapshot id and the seal key id", async () => {
  const port = gateWith(recordsForAllFacts());
  expect(await firstValueMissing(port, environment)).toEqual([]);
});

test("keeps a rehearsal record, which has its own environment and name, in that environment only", async () => {
  const port = gateWith(
    recordsForAllFacts({
      environment: "kore-local",
      drill: "rehearsal-restore-drill",
    }),
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
  expect(await firstValueMissing(port, "kore-local")).toEqual([]);
});

test("takes the restore fact of kore-nonprod from a kore-nonprod record only, not from a kore-local rehearsal", async () => {
  const port = gateWith([
    recordOf({ environment: "kore-local", drill: "rehearsal-restore-drill" }),
  ]);
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
  expect(await firstValueMissing(port, "kore-local")).toEqual([
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("counts a record of another environment as missing, so its fact is missing here", async () => {
  const port = gateWith(recordsForAllFacts({ environment: "kore-local" }));
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test.each([
  ["environment", { environment: "" }],
  ["snapshot id", { snapshotId: "" }],
  ["seal key id", { sealKeyId: "" }],
])(
  "counts a record as missing when it lacks the %s",
  async (_name, overrides) => {
    const port = gateWith(recordsForAllFacts(overrides));
    expect(await firstValueMissing(port, environment)).toEqual([
      "restoreDrillPassed",
      "snapshotJobRan",
      "offBoxCopiesConfirmed",
    ]);
  },
);

test("counts a record as missing when it has no environment", async () => {
  await expectMissing(recordsWithout("environment"));
});

test("counts a record as missing when it has no snapshot id", async () => {
  await expectMissing(recordsWithout("snapshotId"));
});

test("counts a record as missing when it has no seal key id", async () => {
  await expectMissing(recordsWithout("sealKeyId"));
});

test("counts a record as missing when it did not pass", async () => {
  const port = gateWith(recordsForAllFacts({ passed: false }));
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("counts a record with no passed field and no result as missing", async () => {
  const records = recordsForAllFacts().map((record) => {
    delete record.passed;
    return record;
  });
  const port = gateWith(records);
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

test("counts a record as missing when it names no drill", async () => {
  const port = gateWith(recordsForAllFacts({ drill: "" }));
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

test("counts a record as missing when it has no date", async () => {
  const records = recordsForAllFacts().map((record) => {
    const withoutDate: Partial<DrillRecord> = { ...record };
    delete withoutDate.date;
    return withoutDate as DrillRecord;
  });
  await expectMissing(records);
});

test("counts a record with a future date as missing", async () => {
  await expectMissing(
    recordsForAllFacts({ date: new Date(now.getTime() + day).toISOString() }),
  );
});

test("refuses a record whose snapshot id is not a snapshot timestamp", async () => {
  const port = gateWith(recordsForAllFacts({ snapshotId: "latest" }));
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

test("refuses every record when the store names no current seal key id", async () => {
  const port = gateWith(recordsForAllFacts(), { currentKey: undefined });
  expect(await firstValueMissing(port, environment)).toEqual([
    "restoreDrillPassed",
    "snapshotJobRan",
    "offBoxCopiesConfirmed",
  ]);
});

const token = "token-acme-writer";
const caller: Caller = { suborg: "acme", roles: ["write"] };
const put: SecretsRequest = {
  method: "PUT",
  path: "/v1/suborgs/acme/secrets/billing/api-key",
  authorization: `Bearer ${token}`,
  body: JSON.stringify({ value: "value-under-test-7f3a" }),
};

function apiDeps(
  firstValue: DrillRecordsPort,
  options: { flagOn?: boolean } = {},
) {
  const write = vi.fn(async () => ({ version: 1 }));
  const records = firstValue;
  return {
    deps: {
      verifier: { verify: async (candidate: string) =>
        candidate === token ? caller : undefined },
      store: {
        write,
        list: vi.fn(async () => []),
        currentVersion: vi.fn(async () => undefined),
        delete: vi.fn(async () => {}),
      },
      log: vi.fn(),
      flagOn: () => options.flagOn ?? true,
      environment,
      firstValue: recordedFirstValueFacts({
        records,
        currentKey: { read: async () => currentKey },
        now: () => now,
      }),
      restorableBackup: refusesEveryRestorableBackup,
    },
    write,
  };
}

test("the API passes its environment to the first-value port, so a record of another environment refuses the write", async () => {
  const { deps, write } = apiDeps({
    read: async () => recordsForAllFacts({ environment: "kore-local" }),
  });
  const response = await handleSecretsRequest(put, deps);
  expect(response.status).toBe(409);
  expect(JSON.stringify(response.body)).toContain("`restoreDrillPassed`");
  expect(write).not.toHaveBeenCalled();
});

test("the API accepts the first value when the record of its own environment holds every fact", async () => {
  const { deps, write } = apiDeps({
    read: async () => recordsForAllFacts(),
  });
  const response = await handleSecretsRequest(put, deps);
  expect(response.status).toBe(200);
  expect(write).toHaveBeenCalledWith(
    "acme/billing/api-key",
    "value-under-test-7f3a",
  );
});

test("the API reads no drill record while the secrets-api flag is off", async () => {
  const read = vi.fn(async () => recordsForAllFacts());
  const { deps } = apiDeps({ read }, { flagOn: false });
  const response = await handleSecretsRequest(put, deps);
  expect(response.status).toBe(404);
  expect(read).not.toHaveBeenCalled();
});
