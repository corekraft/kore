import { expect, test } from "vitest";
import { runBackup } from "../src/cluster/index.js";
import {
  APP_OBJECT,
  APP_TIME,
  CANARY_NEW_MANIFEST,
  CANARY_NEW_TIME,
  CANARY_PLAINTEXT,
  DRILL,
  RECOVERY,
  VPS,
  backupDeps,
  backupJob,
} from "./backup-weekly-drill-support.js";

test("a canary backup's manifest names the drill-only recipient last, and a real-data backup's manifest never names it", async () => {
  const objects = new Map<string, string>();
  await runBackup(
    backupDeps(objects, CANARY_PLAINTEXT),
    backupJob("canary", CANARY_NEW_TIME, true),
  );
  await runBackup(
    backupDeps(objects, "real customer rows"),
    backupJob("app", APP_TIME, false),
  );

  expect(JSON.parse(objects.get(CANARY_NEW_MANIFEST)!).recipients).toEqual([
    VPS,
    RECOVERY,
    DRILL,
  ]);
  expect(
    JSON.parse(objects.get(`${APP_OBJECT}.manifest.json`)!).recipients,
  ).toEqual([VPS, RECOVERY]);
});

test("a real-data backup that names the drill-only recipient is refused, and nothing is stored", async () => {
  const objects = new Map<string, string>();

  await expect(
    runBackup(backupDeps(objects, "real customer rows"), {
      ...backupJob("app", APP_TIME, false),
      drillRecipient: DRILL,
    }),
  ).rejects.toThrow(
    "the drill-only recipient encrypts canary backups only; a real-data backup is never encrypted to it",
  );
  expect(objects.size).toBe(0);
});
