import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  DestroyBackupRefusedError,
  guardDestroy,
  refuseGate,
  type DestroyBackupOptions,
  type FinalBackup,
} from "./backup-gates.js";
import { NotBuiltError, type RestorableVerdict } from "./backup-records.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) {
    throw new TypeError(`expected an Error, got ${String(error)}`);
  }
  return error.message;
}

const restorable = (database: string): Promise<RestorableVerdict> =>
  Promise.resolve({ restorable: true, database });

const notRestorable =
  (reason: string) =>
  (database: string): Promise<RestorableVerdict> =>
    Promise.resolve({ restorable: false, database, reason });

const finalBackupOk = (database: string): Promise<FinalBackup> =>
  Promise.resolve({ ok: true, location: `final:${database}` });

function options(
  overrides: Partial<DestroyBackupOptions> = {},
): DestroyBackupOptions {
  return {
    environment: { features: { "database-backups": true } },
    purgeData: false,
    retained: ["app"],
    restorable,
    takeFinalBackup: finalBackupOk,
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("the destroy gate refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => refuseGate("destroy")).toThrow(NotBuiltError);
  expect(() => refuseGate("destroy")).toThrow(
    "kore platform destroy is not built yet: it is gated by the flag database-backups and built by #1654",
  );
});

test("the rollout gate refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => refuseGate("rollout")).toThrow(NotBuiltError);
  expect(() => refuseGate("rollout")).toThrow(
    "gated by the flag database-backups and built by #1655",
  );
});

test("the up --recover gate refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => refuseGate("recover")).toThrow(NotBuiltError);
  expect(() => refuseGate("recover")).toThrow(
    "kore platform up --recover is not built yet: it is gated by the flag database-backups and built by #1662",
  );
});

test("with database-backups off the destroy runs as before, asking no verdict and taking no backup", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const verdict = vi.fn(notRestorable("no backup yet"));
  const finalBackup = vi.fn(finalBackupOk);
  const removal = vi.fn(async () => {});

  const outcome = await guardDestroy(
    options({
      retained: ["app"],
      restorable: verdict,
      takeFinalBackup: finalBackup,
    }),
    removal,
  );

  expect(outcome).toEqual({ outcome: "not-gated" });
  expect(removal).toHaveBeenCalledOnce();
  expect(verdict).not.toHaveBeenCalled();
  expect(finalBackup).not.toHaveBeenCalled();
});

test("the destroy passes without a backup when every retained database has a restorable backup", async () => {
  const finalBackup = vi.fn(finalBackupOk);
  const removal = vi.fn(async () => {});

  const outcome = await guardDestroy(
    options({
      retained: ["app", "reporting"],
      takeFinalBackup: finalBackup,
    }),
    removal,
  );

  expect(outcome).toEqual({ outcome: "passed", backedUp: [] });
  expect(finalBackup).not.toHaveBeenCalled();
  expect(removal).toHaveBeenCalledOnce();
});

test("the destroy is refused naming each database without a restorable backup and the fix, and removes nothing", async () => {
  const removal = vi.fn(async () => {});
  const finalBackup = vi.fn(finalBackupOk);

  const error = await guardDestroy(
    options({
      retained: ["app", "reporting"],
      restorable: (database) =>
        database === "reporting"
          ? notRestorable(
              "the newest backup of reporting is not under 24 hours old",
            )(database)
          : restorable(database),
      takeFinalBackup: finalBackup,
    }),
    removal,
  ).catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(DestroyBackupRefusedError);
  const message = messageOf(error);
  expect(message).toContain("reporting has no restorable backup");
  expect(message).toContain(
    "the newest backup of reporting is not under 24 hours old",
  );
  expect(message).toContain("--purge-data");
  expect(message).toContain(
    "on-demand backup (kore data backup, #1649) is not built yet",
  );
  expect(message).not.toContain("Back each one up");
  expect(message).not.toContain("app has no restorable backup");
  expect(finalBackup).not.toHaveBeenCalled();
  expect(removal).not.toHaveBeenCalled();
});

test("--purge-data takes a final backup of every retained database before the removal, and reports where each one is", async () => {
  const finalBackup = vi.fn(finalBackupOk);
  const removal = vi.fn(async () => {});

  const outcome = await guardDestroy(
    options({
      purgeData: true,
      retained: ["app", "reporting"],
      takeFinalBackup: finalBackup,
    }),
    removal,
  );

  expect(outcome).toEqual({
    outcome: "passed",
    backedUp: [
      { database: "app", location: "final:app" },
      { database: "reporting", location: "final:reporting" },
    ],
  });
  expect(finalBackup).toHaveBeenCalledTimes(2);
  expect(removal).toHaveBeenCalledOnce();
  expect(Math.max(...finalBackup.mock.invocationCallOrder)).toBeLessThan(
    removal.mock.invocationCallOrder[0]!,
  );
});

test("--purge-data passes a destroy whose database has no restorable backup, once its final backup is taken", async () => {
  const finalBackup = vi.fn(finalBackupOk);
  const removal = vi.fn(async () => {});

  const outcome = await guardDestroy(
    options({
      purgeData: true,
      retained: ["reporting"],
      restorable: notRestorable("no backup yet"),
      takeFinalBackup: finalBackup,
    }),
    removal,
  );

  expect(outcome).toEqual({
    outcome: "passed",
    backedUp: [{ database: "reporting", location: "final:reporting" }],
  });
  expect(removal).toHaveBeenCalledOnce();
});

test("--purge-data is refused before any removal when a final backup fails, naming the database and that nothing was removed", async () => {
  const removal = vi.fn(async () => {});
  const finalBackup = vi.fn((database: string): Promise<FinalBackup> =>
    database === "reporting"
      ? Promise.resolve({
          ok: false,
          reason: "the target refused the upload",
        })
      : finalBackupOk(database),
  );

  const error = await guardDestroy(
    options({
      purgeData: true,
      retained: ["app", "reporting"],
      takeFinalBackup: finalBackup,
    }),
    removal,
  ).catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(DestroyBackupRefusedError);
  const message = messageOf(error);
  expect(message).toContain("reporting");
  expect(message).toContain("the target refused the upload");
  expect(message).toContain("Nothing was removed");
  expect(removal).not.toHaveBeenCalled();
});

test("a destroy with no retained database passes without asking for a verdict or a backup", async () => {
  const verdict = vi.fn(restorable);
  const finalBackup = vi.fn(finalBackupOk);
  const removal = vi.fn(async () => {});

  const outcome = await guardDestroy(
    options({
      retained: [],
      restorable: verdict,
      takeFinalBackup: finalBackup,
    }),
    removal,
  );

  expect(outcome).toEqual({ outcome: "passed", backedUp: [] });
  expect(verdict).not.toHaveBeenCalled();
  expect(finalBackup).not.toHaveBeenCalled();
  expect(removal).toHaveBeenCalledOnce();
});

test("--purge-data asks for final backups and no restorable verdict", async () => {
  const verdict = vi.fn(restorable);
  const finalBackup = vi.fn(finalBackupOk);

  await guardDestroy(
    options({
      purgeData: true,
      retained: ["app"],
      restorable: verdict,
      takeFinalBackup: finalBackup,
    }),
    async () => {},
  );

  expect(verdict).not.toHaveBeenCalled();
  expect(finalBackup.mock.calls).toEqual([["app"]]);
});

test("a destroy refused for a missing restorable backup says it repeats once each reason no longer holds, never waiting on the daily job, and names no flag to turn off", async () => {
  const removal = vi.fn(async () => {});

  const error = await guardDestroy(
    options({
      retained: ["app"],
      restorable: notRestorable("no backup yet"),
    }),
    removal,
  ).catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(DestroyBackupRefusedError);
  const message = messageOf(error);
  expect(message).toContain("Nothing was removed");
  expect(message).toContain(
    "once the reason given for each database no longer holds",
  );
  expect(message).not.toContain("daily job");
  expect(message).not.toMatch(/database-backups off/);
  expect(removal).not.toHaveBeenCalled();
});

test("--purge-data refused for a final backup that fails says it repeats once that backup can be taken, not to fix it, and names no flag to turn off", async () => {
  const removal = vi.fn(async () => {});
  const failed = (database: string): Promise<FinalBackup> =>
    Promise.resolve({
      ok: false,
      reason: `the on-demand backup of ${database} is not built`,
    });

  const error = await guardDestroy(
    options({
      purgeData: true,
      retained: ["app"],
      takeFinalBackup: failed,
    }),
    removal,
  ).catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(DestroyBackupRefusedError);
  const message = messageOf(error);
  expect(message).toContain("once that final backup can be taken");
  expect(message).not.toContain("Fix that backup");
  expect(message).not.toMatch(/database-backups off/);
  expect(removal).not.toHaveBeenCalled();
});
