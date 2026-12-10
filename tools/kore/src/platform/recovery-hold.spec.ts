import { expect, test, vi } from "vitest";
import {
  decideRecoveryHold,
  type RecoveryHoldInputs,
} from "./recovery-hold.js";

const restoredOnly =
  (restored: readonly string[]) =>
  (database: string): Promise<boolean> =>
    Promise.resolve(restored.includes(database));

const noneUncopied = (): Promise<readonly string[]> => Promise.resolve([]);

function inputs(
  overrides: Partial<RecoveryHoldInputs> = {},
): RecoveryHoldInputs {
  return {
    environment: "vps",
    backedUpDatabases: ["app"],
    emptyOnPurpose: [],
    isRestored: restoredOnly(["app"]),
    uncopiedServices: noneUncopied,
    ...overrides,
  };
}

test("holds while a backed-up database is not restored, and names it with the command that restores it", async () => {
  const hold = await decideRecoveryHold(
    inputs({ isRestored: restoredOnly([]) }),
  );

  expect(hold).toEqual({
    held: true,
    blockers: [
      {
        subject: "app",
        reason: "app is backed up but not restored yet, so the hold stays",
        clearedBy:
          "kore data restore --environment vps --from <object key of the newest backup of app>",
      },
    ],
  });
});

test("holds while a service's images are not copied, and names that service with the command that copies it", async () => {
  const hold = await decideRecoveryHold(
    inputs({ uncopiedServices: () => Promise.resolve(["frontend"]) }),
  );

  expect(hold).toEqual({
    held: true,
    blockers: [
      {
        subject: "frontend",
        reason: "the images of frontend are not copied yet, so the hold stays",
        clearedBy: "kore images copy-app --environment vps --service frontend",
      },
    ],
  });
});

test("lists every blocker when a database is unrestored and a service is uncopied at once", async () => {
  const hold = await decideRecoveryHold(
    inputs({
      isRestored: restoredOnly([]),
      uncopiedServices: () => Promise.resolve(["frontend"]),
    }),
  );

  expect(hold).toMatchObject({ held: true });
  if (!hold.held) {
    throw new TypeError("expected a held decision");
  }
  expect(hold.blockers.map((blocker) => blocker.subject)).toEqual([
    "app",
    "frontend",
  ]);
});

test("a database named empty on purpose does not hold, and is never asked whether it is restored", async () => {
  const isRestored = vi.fn(restoredOnly([]));

  const hold = await decideRecoveryHold(
    inputs({
      backedUpDatabases: ["reporting"],
      emptyOnPurpose: ["reporting"],
      isRestored,
    }),
  );

  expect(hold).toEqual({ held: false });
  expect(isRestored).not.toHaveBeenCalled();
});

test("lifts the hold once every backed-up database is restored and every image is copied", async () => {
  const hold = await decideRecoveryHold(
    inputs({
      backedUpDatabases: ["app", "reporting"],
      isRestored: restoredOnly(["app", "reporting"]),
      uncopiedServices: noneUncopied,
    }),
  );

  expect(hold).toEqual({ held: false });
});

test("lifts the hold for a database named empty on purpose once the images are copied", async () => {
  const hold = await decideRecoveryHold(
    inputs({
      backedUpDatabases: ["reporting"],
      emptyOnPurpose: ["reporting"],
      isRestored: restoredOnly([]),
    }),
  );

  expect(hold).toEqual({ held: false });
});
