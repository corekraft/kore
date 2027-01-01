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

describe("a start that cannot read the namespace openbao", () => {
  test("stops the start and changes nothing", async () => {
    const scratch = await makeScratch();
    try {
      await seedFailedRun(scratch.root);
      const cluster = clusterWith({});
      cluster.uidOf.mockRejectedValue(
        new Error("kubectl get namespace failed: the server is unreachable"),
      );

      const start = await startRun(scratch.root, cluster);

      expect(start.code).toBe(1);
      expect(start.errors).toHaveBeenCalledWith(
        expect.stringContaining("the server is unreachable"),
      );
      expect(start.installAndLogin).not.toHaveBeenCalled();
      expect(await loginStateOf(scratch.root)).toEqual({
        passed: passedLoginSteps,
        namespaceMadeByRun: true,
      });
      expect(await stackFoldersOf(scratch.root)).toEqual(stackNames);
    } finally {
      await scratch.remove();
    }
  });
});
