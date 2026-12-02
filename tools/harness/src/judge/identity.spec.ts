import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readIdentity } from "./identity.js";
import { file } from "./tooling.fixtures.js";

const RANGE = { base: "b", head: "h", pattern: "no-behaviour-change" } as const;
const FILES = [file("a.ts"), file("b.ts")];

const run = vi.fn<Runner["run"]>();
const runnerOf = (stdout: string): Runner => {
  run.mockResolvedValue({ stdout, stderr: "", code: 1 });
  return { run };
};

beforeEach(() => {
  run.mockReset();
});

describe("readIdentity", () => {
  it("runs the identity check between the two commits in the repository root", async () => {
    const runner = runnerOf('{"checked":2,"failures":[]}');
    await readIdentity(runner, "/repo", RANGE, FILES);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "mise",
      ["run", "identity-check", "b", "h"],
      { cwd: "/repo" },
    );
  });

  it("proves every changed path the check did not fail", async () => {
    const runner = runnerOf(
      '{"checked":2,"failures":[{"path":"b.ts","reason":"differs"}]}',
    );
    expect([...(await readIdentity(runner, "/repo", RANGE, FILES))]).toEqual([
      "a.ts",
    ]);
  });

  it("proves nothing when the check printed no result", async () => {
    expect(
      (await readIdentity(runnerOf("oops"), "/repo", RANGE, FILES)).size,
    ).toBe(0);
  });

  it("never proves a deleted or renamed path", async () => {
    const files = [
      { ...file("gone.ts"), deleted: true },
      file("new.ts", [], "old.ts"),
    ];
    const proven = await readIdentity(
      runnerOf('{"checked":2,"failures":[]}'),
      "/repo",
      RANGE,
      files,
    );
    expect(proven.size).toBe(0);
  });

  it("does not run the check for another pattern", async () => {
    const proven = await readIdentity(
      runnerOf('{"failures":[]}'),
      "/repo",
      { ...RANGE, pattern: "feature-flagged" },
      FILES,
    );
    expect(proven.size).toBe(0);
    expect(run).not.toHaveBeenCalled();
  });
});
