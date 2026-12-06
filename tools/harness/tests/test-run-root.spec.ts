import { describe, expect, it } from "vitest";
import {
  isOwnRunRoot,
  runIsAlive,
  staleHostRoots,
} from "./test-run-root-support.js";

const PREFIX = "kore-test-run-";
const LIVE = new Set([100, 200]);
const isAlive = (pid: number) => LIVE.has(pid);

describe("the run roots a harness integration run leaves in the temp directory", () => {
  it("names the run roots of runs that have ended, and keeps the roots of runs still alive", () => {
    expect(
      staleHostRoots(
        PREFIX,
        ["kore-test-run-100-AbC123", "kore-test-run-300-xyz789"],
        isAlive,
      ),
    ).toEqual(["kore-test-run-300-xyz789"]);
  });

  it("never names a folder of another suite, or one without a run id", () => {
    expect(
      staleHostRoots(
        PREFIX,
        [
          "harness-integration-host-300-abc",
          "kore-unit-host-300-abc",
          "kore-test-run-abc-1",
          "kore-test-run-300x-1",
          "kore-test-run-",
        ],
        isAlive,
      ),
    ).toEqual([]);
  });

  it("names only this run's own root, and no other run's or suite's folder", () => {
    expect(isOwnRunRoot("kore-test-run-100-AbC123", 100)).toBe(true);
    expect(isOwnRunRoot("kore-test-run-200-AbC123", 100)).toBe(false);
    expect(isOwnRunRoot("kore-test-run-1000-abc", 100)).toBe(false);
    expect(isOwnRunRoot("harness-integration-host-100-A", 100)).toBe(false);
  });

  it("treats a run whose process it cannot signal as alive, and one that has exited as ended", () => {
    const exited = Object.assign(new Error("no such process"), {
      code: "ESRCH",
    });
    const denied = Object.assign(new Error("not permitted"), {
      code: "EPERM",
    });
    expect(runIsAlive(42, () => true)).toBe(true);
    expect(
      runIsAlive(42, () => {
        throw exited;
      }),
    ).toBe(false);
    expect(
      runIsAlive(42, () => {
        throw denied;
      }),
    ).toBe(true);
  });
});
