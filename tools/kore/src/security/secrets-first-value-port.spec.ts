import { expect, test, vi } from "vitest";
import { firstValueMissing } from "./secrets-first-value-gate.js";
import { noCurrentKeyId } from "./secrets-first-value-records.js";
import { firstValuePortOf } from "./secrets-first-value-port.js";
import { restoreDrillFilePath } from "./secrets-restore-drill-file.js";
import { sealKeyIdPort } from "./secrets-seal-key-id.js";

const now = Date.parse("2026-12-30T12:00:00.000Z");
const environment = "kore-nonprod";
const sealKeyId = "made-up-nonprod-static-seal-1";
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
  sealKeyId,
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
  const port = firstValuePortOf(
    readFile,
    () => now,
    sealKeyIdPort({ SECRETS_API_SEAL_KEY_ID: sealKeyId }),
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "offBoxCopiesConfirmed",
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
    sealKeyIdPort({ SECRETS_API_SEAL_KEY_ID: sealKeyId }),
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    ...allDrillFacts,
    "listenerSpeaksTls",
  ]);
});

test("refuses every drill fact while the release names no seal key id, even for a good file", async () => {
  const port = firstValuePortOf(
    () => goodFile,
    () => now,
    sealKeyIdPort({}),
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    ...allDrillFacts,
    "listenerSpeaksTls",
  ]);
});

test("the stub key id port refuses every drill fact, as the gate did before the seal key id was set", async () => {
  const port = firstValuePortOf(
    () => goodFile,
    () => now,
    noCurrentKeyId,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    ...allDrillFacts,
    "listenerSpeaksTls",
  ]);
});
