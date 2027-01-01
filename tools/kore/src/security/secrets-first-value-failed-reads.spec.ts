import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";
import { firstValueMissing } from "./secrets-first-value-gate.js";
import { recordedFirstValueFacts } from "./secrets-first-value-records.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";

const now = new Date("2026-12-30T12:00:00.000Z");
const environment = "nonprod";
const currentKey = "made-up-nonprod-static-seal-1";
const refusedFacts = [
  "restoreDrillPassed",
  "snapshotJobRan",
  "offBoxCopiesConfirmed",
];

test("reports the failed drill records read by name and keeps its log line", async () => {
  const log = vi.fn();
  const port = recordedFirstValueFacts({
    records: {
      read: async () => {
        throw new Error("drill store unavailable");
      },
    },
    currentKey: { read: async () => currentKey },
    now: () => now,
    log,
  });
  expect(await firstValueMissing(port, environment)).toEqual({
    missing: refusedFacts,
    failedReads: ["drill records"],
  });
  expect(log.mock.calls.map(([line]) => String(line))).toContain(
    "The read of the drill records failed with drill store unavailable. The first-value gate counts the facts as missing.",
  );
});

test("reports the failed current key read by name and keeps its log line", async () => {
  const log = vi.fn();
  const port = recordedFirstValueFacts({
    records: { read: async () => [] },
    currentKey: {
      read: async () => {
        throw new Error("seal store unavailable");
      },
    },
    now: () => now,
    log,
  });
  expect(await firstValueMissing(port, environment)).toEqual({
    missing: refusedFacts,
    failedReads: ["current key"],
  });
  expect(log.mock.calls.map(([line]) => String(line))).toContain(
    "The read of the current key failed with seal store unavailable. The first-value gate counts the facts as missing.",
  );
});

test("reports both failed reads in source order", async () => {
  const port = recordedFirstValueFacts({
    records: {
      read: async () => {
        throw new Error("drill store unavailable");
      },
    },
    currentKey: {
      read: async () => {
        throw new Error("seal store unavailable");
      },
    },
    now: () => now,
    log: vi.fn(),
  });
  expect(await firstValueMissing(port, environment)).toEqual({
    missing: refusedFacts,
    failedReads: ["drill records", "current key"],
  });
});

const deletePath = "/v1/suborgs/acme/secrets/billing/api-key";
const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
};

function deleteDependencies(
  failedReads: readonly ("drill records" | "current key")[],
) {
  const currentVersion = vi.fn(async () => 3);
  const deleted = vi.fn(async () => {});
  return {
    deps: {
      verifier: { verify: async (token: string) => tokens[token] },
      store: {
        write: vi.fn(async () => ({ version: 1 })),
        list: vi.fn(async () => []),
        currentVersion,
        delete: deleted,
      },
      log: vi.fn(),
      flagOn: () => true,
      environment: "kore-nonprod",
      firstValue: {
        read: async () => ({ facts: {}, failedReads }),
      },
      restorableBackup: refusesEveryRestorableBackup,
    },
    currentVersion,
    deleted,
  };
}

const remove = (token: string): SecretsRequest => ({
  method: "DELETE",
  path: deletePath,
  authorization: `Bearer ${token}`,
  ifMatch: "3",
});

const failedDrillRecordsText =
  'This API could not read the drill records, so it cannot tell whether these facts are recorded. Find the line "The read of the drill records failed" in the log of the secrets API, repair that source, then send the request again.';

const failedCurrentKeyText =
  'This API could not read the current key, so it cannot tell whether these facts are recorded. Find the line "The read of the current key failed" in the log of the secrets API, repair that source, then send the request again.';

const failedBothReadsText =
  'This API could not read the drill records and the current key, so it cannot tell whether these facts are recorded. Find the lines "The read of the drill records failed" and "The read of the current key failed" in the log of the secrets API, repair those sources, then send the request again.';

test.each([
  [
    "the drill records read fails",
    ["drill records"],
    `Nothing was deleted. ${failedDrillRecordsText}`,
  ],
  [
    "the current key read fails",
    ["current key"],
    `Nothing was deleted. ${failedCurrentKeyText}`,
  ],
  [
    "both reads fail",
    ["drill records", "current key"],
    `Nothing was deleted. ${failedBothReadsText}`,
  ],
] as const)(
  "refuses a delete with 409 and the failed-read text when %s",
  async (_name, failedReads, expected) => {
    const { deps, currentVersion, deleted } = deleteDependencies(failedReads);
    const response = await handleSecretsRequest(
      remove("token-acme-writer"),
      deps,
    );
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: expected });
    expect(JSON.stringify(response.body)).not.toContain(
      "No source of these facts exists yet",
    );
    expect(currentVersion).not.toHaveBeenCalled();
    expect(deleted).not.toHaveBeenCalled();
  },
);
