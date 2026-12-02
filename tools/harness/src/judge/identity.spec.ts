import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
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
    const runner = runnerOf(
      '{"files":[{"path":"a.ts","result":"identical"},{"path":"b.ts","result":"identical"}]}',
    );
    await readIdentity(runner, "/repo", RANGE, FILES);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "mise",
      ["run", "identity-check", "--", "--json", "b", "h", "a.ts", "b.ts"],
      { cwd: "/repo" },
    );
  });

  it("proves only the paths the check found identical, not different or unsupported", async () => {
    const runner = runnerOf(
      '{"files":[{"path":"a.ts","result":"identical"},{"path":"b.ts","result":"different"}]}',
    );
    expect([...(await readIdentity(runner, "/repo", RANGE, FILES))]).toEqual([
      "a.ts",
    ]);
  });

  it("fails with the command and its fix when the check printed no JSON", async () => {
    await expect(
      readIdentity(runnerOf("oops"), "/repo", RANGE, FILES),
    ).rejects.toThrow(/mise run identity-check did not print the JSON.*fix/s);
  });

  it("fails when the JSON holds no files list", async () => {
    await expect(
      readIdentity(runnerOf('{"checked":2}'), "/repo", RANGE, FILES),
    ).rejects.toThrow(JudgeError);
  });

  it("never proves a deleted or renamed path", async () => {
    const files = [
      { ...file("gone.ts"), deleted: true },
      file("new.ts", [], "old.ts"),
    ];
    const proven = await readIdentity(
      runnerOf(
        '{"files":[{"path":"a.ts","result":"identical"},{"path":"b.ts","result":"identical"}]}',
      ),
      "/repo",
      RANGE,
      files,
    );
    expect(proven.size).toBe(0);
  });

  it("does not run the check for another pattern", async () => {
    const proven = await readIdentity(
      runnerOf('{"files":[{"path":"a.ts","result":"identical"}]}'),
      "/repo",
      { ...RANGE, pattern: "feature-flagged" },
      FILES,
    );
    expect(proven.size).toBe(0);
    expect(run).not.toHaveBeenCalled();
  });
});
