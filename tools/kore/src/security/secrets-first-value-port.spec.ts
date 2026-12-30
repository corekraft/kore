import { expect, test, vi } from "vitest";
import { firstValueMissing } from "./secrets-first-value-gate.js";
import { firstValuePortOf } from "./secrets-first-value-port.js";
import { restoreDrillFilePath } from "./secrets-restore-drill-file.js";

const now = Date.parse("2026-12-30T12:00:00.000Z");
const environment = "kore-nonprod";
const allDrillFacts = [
  "restoreDrillPassed",
  "snapshotJobRan",
  "offBoxCopiesConfirmed",
];

const goodFile = JSON.stringify({
  schemaVersion: 1,
  environment,
  drill: "made-up-nonprod-restore-drill",
  date: "2026-12-29T12:00:00.000Z",
  snapshotId: "2026-12-29T03-00-00Z",
  sealKeyId: "made-up-nonprod-static-seal-1",
  valueSha256: "a".repeat(64),
  run: "made-up-run-link",
  snapshotJob: "made-up-snapshot-job-1",
});

test("reads the restore drill file at its fixed path, and no other path", async () => {
  const readFile = vi.fn((path: string) => {
    if (path !== restoreDrillFilePath) {
      throw new Error("made-up path is not the restore drill file");
    }
    return goodFile;
  });
  const port = firstValuePortOf(readFile, () => now);
  expect(await firstValueMissing(port, environment)).toEqual([
    ...allDrillFacts,
    "listenerSpeaksTls",
  ]);
  expect(readFile).toHaveBeenCalledWith(restoreDrillFilePath);
});

test("refuses every drill fact while the restore drill file cannot be read", async () => {
  const port = firstValuePortOf(
    () => {
      throw new Error("made-up file is not mounted");
    },
    () => now,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    ...allDrillFacts,
    "listenerSpeaksTls",
  ]);
});
