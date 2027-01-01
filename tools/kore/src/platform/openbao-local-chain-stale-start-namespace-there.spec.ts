import { describe, expect, test } from "vitest";
import {
  loginStateOf,
  makeScratch,
  passedLoginSteps,
  seedFailedRun,
  stackFoldersOf,
  stackNames,
} from "./openbao-local-chain-stale-start.fixtures.js";
import {
  clusterWith,
  startRun,
} from "./openbao-local-chain-stale-start-run.fixtures.js";

describe("a start while the namespace openbao stands", () => {
  test("resets nothing: the login record and the stack folders stay as they were", async () => {
    const scratch = await makeScratch();
    try {
      await seedFailedRun(scratch.root);
      const cluster = clusterWith({
        openbao: "uid-openbao",
        "kore-credential-provider": "uid-credential",
      });

      const start = await startRun(scratch.root, cluster);

      expect(start.code).toBe(0);
      expect(await loginStateOf(scratch.root)).toEqual({
        passed: passedLoginSteps,
        namespaceMadeByRun: true,
      });
      expect(await stackFoldersOf(scratch.root)).toEqual(stackNames);
      expect(start.installAndLogin).not.toHaveBeenCalled();
    } finally {
      await scratch.remove();
    }
  });
});
