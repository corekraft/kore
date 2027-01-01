import { describe, expect, test } from "vitest";
import {
  chainHasPassed,
  loginStateOf,
  makeScratch,
  seedFailedRun,
  stackFoldersOf,
} from "./openbao-local-chain-stale-start.fixtures.js";
import {
  breakBeforeClearing,
  clusterWith,
  startRun,
  wayBack,
} from "./openbao-local-chain-stale-start-run.fixtures.js";

describe("a start after a break between the removal and the clearing", () => {
  test("refuses, says to run the way back first, and changes nothing", async () => {
    const scratch = await makeScratch();
    try {
      await seedFailedRun(scratch.root);
      const cluster = clusterWith({
        openbao: "uid-openbao",
        "kore-credential-provider": "uid-credential",
      });
      await expect(
        wayBack(scratch.root, cluster, breakBeforeClearing),
      ).rejects.toThrow("the record was cleared");
      const loginBefore = await loginStateOf(scratch.root);
      const foldersBefore = await stackFoldersOf(scratch.root);

      const start = await startRun(scratch.root, cluster);

      expect(start.code).toBe(1);
      expect(start.errors).toHaveBeenCalledWith(
        expect.stringContaining("run the way back first"),
      );
      expect(start.installAndLogin).not.toHaveBeenCalled();
      expect(await loginStateOf(scratch.root)).toEqual(loginBefore);
      expect(await stackFoldersOf(scratch.root)).toEqual(foldersBefore);
      expect(await chainHasPassed(scratch.root)).toBe(true);
    } finally {
      await scratch.remove();
    }
  });
});
