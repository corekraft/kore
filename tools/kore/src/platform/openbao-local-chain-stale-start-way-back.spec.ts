import { describe, expect, test } from "vitest";
import {
  loginStateOf,
  makeScratch,
  seedFailedRun,
  stackFoldersOf,
} from "./openbao-local-chain-stale-start.fixtures.js";
import {
  clusterWith,
  printedLines,
  startRun,
  wayBack,
} from "./openbao-local-chain-stale-start-run.fixtures.js";

describe("a start after the way back", () => {
  test("resets the login record to the seal key, removes the four stack folders, and runs the install again", async () => {
    const scratch = await makeScratch();
    try {
      await seedFailedRun(scratch.root);
      const cluster = clusterWith({
        openbao: "uid-openbao",
        "kore-credential-provider": "uid-credential",
      });
      await wayBack(scratch.root, cluster);

      const start = await startRun(scratch.root, cluster);

      expect(await loginStateOf(scratch.root)).toEqual({
        passed: ["make-seal-key"],
        namespaceMadeByRun: false,
      });
      expect(await stackFoldersOf(scratch.root)).toEqual([]);
      expect(start.installAndLogin).toHaveBeenCalledTimes(1);
      expect(printedLines(start.printed)).toEqual(
        expect.arrayContaining([expect.stringContaining("install-openbao")]),
      );
    } finally {
      await scratch.remove();
    }
  });
});
