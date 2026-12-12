import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { resolveBdDatabase } from "./database.js";
import { LanesError, NoBdDatabaseError } from "./lanes-error.js";

function runnerReturning(result: Partial<RunResult>) {
  const run = vi.fn<Runner["run"]>(() =>
    Promise.resolve({ stdout: "", stderr: "", code: 0, ...result }),
  );
  const runner: Runner = { run };
  return { runner, run };
}

const WHERE = JSON.stringify({
  database_path: "/repo/.beads/embeddeddolt",
  path: "/repo/.beads",
  prefix: "kore",
  schema_version: 1,
});

describe("resolving the bd database once, before any read or write", () => {
  it("asks bd where for the checkout's database, in the checkout's root, and returns its path", async () => {
    const { runner, run } = runnerReturning({ stdout: WHERE });
    await expect(resolveBdDatabase(runner, "/repo")).resolves.toBe(
      "/repo/.beads/embeddeddolt",
    );
    expect(run.mock.calls).toEqual([
      ["bd", ["where", "--json"], { cwd: "/repo" }],
    ]);
  });

  it("makes exactly one call, and it is the read-only bd where", async () => {
    const { runner, run } = runnerReturning({ stdout: WHERE });
    await resolveBdDatabase(runner, "/repo");
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[1]?.[0]).toBe("where");
  });

  it("stops with bd's own message and the fix when bd finds no database", async () => {
    const { runner } = runnerReturning({
      code: 1,
      stdout: JSON.stringify({
        error: "no_beads_directory",
        message: "No active beads workspace found.",
      }),
    });
    const attempt = resolveBdDatabase(runner, "/repo");
    await expect(attempt).rejects.toBeInstanceOf(NoBdDatabaseError);
    await expect(attempt).rejects.toThrow(
      /bd where found no database for \/repo: No active beads workspace found\..*BEADS_DIR.*bd init/,
    );
  });

  it("keeps a workspace that names no database path a plain lanes error, not a missing one", async () => {
    const { runner } = runnerReturning({
      stdout: JSON.stringify({ path: "" }),
    });
    const attempt = resolveBdDatabase(runner, "/repo");
    await expect(attempt).rejects.toBeInstanceOf(LanesError);
    await expect(attempt).rejects.not.toBeInstanceOf(NoBdDatabaseError);
  });

  it("names bd's stderr when bd where fails without a JSON message", async () => {
    const { runner } = runnerReturning({ code: 1, stderr: "bd: crashed\n" });
    await expect(resolveBdDatabase(runner, "/repo")).rejects.toThrow(
      /bd where found no database for \/repo: bd: crashed\./,
    );
  });

  it("refuses output with no database path rather than letting bd pick one later", async () => {
    const { runner } = runnerReturning({
      stdout: JSON.stringify({ path: "" }),
    });
    const attempt = resolveBdDatabase(runner, "/repo");
    await expect(attempt).rejects.toBeInstanceOf(LanesError);
    await expect(attempt).rejects.toThrow(
      /bd where named no database path for \/repo/,
    );
  });

  it("refuses unreadable output from bd where", async () => {
    const { runner } = runnerReturning({ stdout: "not json" });
    await expect(resolveBdDatabase(runner, "/repo")).rejects.toThrow(
      /bd where named no database path for \/repo/,
    );
  });
});
