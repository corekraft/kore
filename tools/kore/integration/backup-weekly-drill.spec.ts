import { expect, test, vi } from "vitest";
import {
  keys,
  MANIFEST_SUFFIX,
  SIGNATURE_SUFFIX,
  signatureFor,
} from "./backup-restore-fixtures.js";
import {
  restorableBackup,
  runBackup,
  runWeeklyRestoreDrill,
} from "../src/cluster/index.js";
import {
  APP_OBJECT,
  APP_TIME,
  CANARY_NEW_MANIFEST,
  CANARY_NEW_OBJECT,
  CANARY_PLAINTEXT,
  CANARY_PREFIX,
  NOW,
  REFUSED_OUTSIDE_PREFIX,
  VPS_ENVIRONMENT,
  WEEKLY_JOB,
  backupDeps,
  backupJob,
  canaryDeps,
  freshnessOf,
  memoryEvidence,
  storeWithBackups,
  healthyAudit,
} from "./backup-weekly-drill-support.js";

function signEvery(objects: Map<string, string>): Map<string, string> {
  for (const [key, body] of objects) {
    if (key.endsWith(MANIFEST_SUFFIX)) {
      objects.set(`${key}${SIGNATURE_SUFFIX}`, signatureFor(body));
    }
  }
  return objects;
}

async function storeSigned(): Promise<Map<string, string>> {
  return signEvery(await storeWithBackups());
}

function canaryOf(
  objects: Map<string, string>,
  overrides: Parameters<typeof canaryDeps>[1] = {},
) {
  return { ...canaryDeps(objects, overrides), signingKeys: keys };
}

test("a weekly drill restores the newest canary backup, checks its rows and records a passed weekly-canary drill of the canary database", async () => {
  const objects = await storeSigned();
  const evidence = memoryEvidence();

  const verdict = await runWeeklyRestoreDrill({
    job: WEEKLY_JOB,
    canary: canaryOf(objects),
    refuseOutsidePrefix: REFUSED_OUTSIDE_PREFIX,
    environment: VPS_ENVIRONMENT,
    evidence,
    now: NOW,
  });

  expect(verdict).toMatchObject({
    verdict: "passed",
    object: CANARY_NEW_OBJECT,
    outcome: { recorded: true },
  });
  expect(evidence.records).toEqual([
    {
      source: "weekly-canary",
      time: NOW.toISOString(),
      database: "canary",
      result: "passed",
    },
  ]);
});

test("the weekly drill reads only the canary prefix, so a real-data backup is never fetched, decrypted or restored", async () => {
  const objects = await storeSigned();
  const deps = canaryOf(objects);

  await runWeeklyRestoreDrill({
    job: WEEKLY_JOB,
    canary: deps,
    refuseOutsidePrefix: REFUSED_OUTSIDE_PREFIX,
    environment: VPS_ENVIRONMENT,
    evidence: memoryEvidence(),
    now: NOW,
  });

  expect(deps.list).toHaveBeenCalledWith(CANARY_PREFIX);
  const fetched = vi.mocked(deps.get).mock.calls.map(([key]) => key);
  expect(fetched.length).toBeGreaterThan(0);
  expect(fetched.every((key) => key.startsWith(CANARY_PREFIX))).toBe(true);
  expect(fetched).not.toContain(APP_OBJECT);
  expect(deps.decrypt).toHaveBeenCalledTimes(1);
  expect(deps.decrypt).toHaveBeenCalledWith(objects.get(CANARY_NEW_OBJECT));
  expect(deps.restore).toHaveBeenCalledTimes(1);
  expect(deps.restore).toHaveBeenCalledWith(CANARY_PLAINTEXT);
});

test("a canary whose restored rows differ from the fixed rows is recorded as a failed weekly-canary drill, and the verdict names the rows read", async () => {
  const objects = await storeSigned();
  const evidence = memoryEvidence();

  const verdict = await runWeeklyRestoreDrill({
    job: WEEKLY_JOB,
    canary: canaryOf(objects, {
      restore: async () => ({
        rows: [{ id: 1, label: "alpha" }],
        audit: healthyAudit,
      }),
    }),
    refuseOutsidePrefix: REFUSED_OUTSIDE_PREFIX,
    environment: VPS_ENVIRONMENT,
    evidence,
    now: NOW,
  });

  expect(verdict).toMatchObject({
    verdict: "failed",
    reason:
      'the restored rows of canary differ from the fixed canary rows: 1 read, 3 expected, and the rows read were [{"id":1,"label":"alpha"}]; check that canary still holds its fixed rows, then run the drill again',
  });
  expect(evidence.records).toEqual([
    {
      source: "weekly-canary",
      time: NOW.toISOString(),
      database: "canary",
      result: "failed",
    },
  ]);
});

test("a canary prefix with no backup is recorded as a failed weekly-canary drill, and nothing is decrypted", async () => {
  const objects = new Map<string, string>();
  await runBackup(
    backupDeps(objects, "real customer rows"),
    backupJob("app", APP_TIME, false),
  );
  signEvery(objects);
  const evidence = memoryEvidence();
  const deps = canaryOf(objects);

  const verdict = await runWeeklyRestoreDrill({
    job: WEEKLY_JOB,
    canary: deps,
    refuseOutsidePrefix: REFUSED_OUTSIDE_PREFIX,
    environment: VPS_ENVIRONMENT,
    evidence,
    now: NOW,
  });

  expect(verdict).toMatchObject({
    verdict: "failed",
    reason: `no canary backup under ${CANARY_PREFIX}: the weekly canary backup has not been written, so check that the daily backup job ran with the canary database listed; nothing was decrypted`,
  });
  expect(deps.decrypt).not.toHaveBeenCalled();
  expect(evidence.records.map((record) => record.result)).toEqual(["failed"]);
});

test("a passed weekly drill makes the canary's newest backup restorable through the rule", async () => {
  const objects = await storeSigned();
  const evidence = memoryEvidence();
  await runWeeklyRestoreDrill({
    job: WEEKLY_JOB,
    canary: canaryOf(objects),
    refuseOutsidePrefix: REFUSED_OUTSIDE_PREFIX,
    environment: VPS_ENVIRONMENT,
    evidence,
    now: NOW,
  });

  const verdict = await restorableBackup("canary", {
    environment: VPS_ENVIRONMENT,
    now: NOW,
    freshness: freshnessOf(objects, CANARY_NEW_MANIFEST),
    evidence,
  });

  expect(verdict).toEqual({ restorable: true, database: "canary" });
});

test("a weekly run that never ran leaves the canary's backup not restorable, and the verdict names the missing passing drill", async () => {
  const objects = await storeSigned();

  const verdict = await restorableBackup("canary", {
    environment: VPS_ENVIRONMENT,
    now: NOW,
    freshness: freshnessOf(objects, CANARY_NEW_MANIFEST),
    evidence: memoryEvidence(),
  });

  expect(verdict).toMatchObject({ restorable: false, database: "canary" });
  expect(verdict).toMatchObject({
    reason: expect.stringContaining("no passing restore drill of any database"),
  });
});

test("a weekly run that failed leaves the canary's backup not restorable, and the verdict names the missing passing drill", async () => {
  const objects = await storeSigned();
  const evidence = memoryEvidence();
  await runWeeklyRestoreDrill({
    job: WEEKLY_JOB,
    canary: canaryOf(objects, { serverMajor: async () => 16 }),
    refuseOutsidePrefix: REFUSED_OUTSIDE_PREFIX,
    environment: VPS_ENVIRONMENT,
    evidence,
    now: NOW,
  });

  const verdict = await restorableBackup("canary", {
    environment: VPS_ENVIRONMENT,
    now: NOW,
    freshness: freshnessOf(objects, CANARY_NEW_MANIFEST),
    evidence,
  });

  expect(evidence.records.map((record) => record.result)).toEqual(["failed"]);
  expect(verdict).toMatchObject({ restorable: false });
  expect(verdict).toMatchObject({
    reason: expect.stringContaining("no passing restore drill of any database"),
  });
});
