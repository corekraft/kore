import { execFileSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  findChange,
  gitWorktreeHost,
  type WorktreeHost,
  worktreeTest,
} from "./find-change.js";
import type { GroupChange } from "./suspects.js";

vi.mock("node:child_process", () => ({
  execFileSync: vi.fn(),
  spawnSync: vi.fn(),
}));

vi.mock("node:fs", () => ({
  rmSync: vi.fn(),
}));

const FAILED = { file: "tools/harness/src/flow/index.spec.ts" };
const CODE = "tools/harness/src/ledger/index.ts";
const SCRATCH = "/repo/.kore/tmp";
const COMMAND = ["mise", "run", "test-related", FAILED.file];

const GROUP_OF_FIVE: GroupChange[] = [1, 2, 3, 4, 5].map((number) => ({
  sha: `commit-${number}`,
  files: [CODE],
}));

const ALL_SHAS = ["commit-1", "commit-2", "commit-3", "commit-4", "commit-5"];

function mockHost(testPasses: boolean) {
  return {
    addWorktree: vi.fn<WorktreeHost["addWorktree"]>(),
    removeWorktree: vi.fn<WorktreeHost["removeWorktree"]>(),
    clearLeftover: vi.fn<WorktreeHost["clearLeftover"]>(),
    runTest: vi.fn<WorktreeHost["runTest"]>(() => testPasses),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("the cause of a failed test", () => {
  it("names the third change of a group of five when the failure starts there", () => {
    const passesAt = (sha: string) =>
      !["commit-3", "commit-4", "commit-5"].includes(sha);

    expect(findChange(GROUP_OF_FIVE, FAILED, passesAt)).toMatchObject({
      found: true,
      cause: { sha: "commit-3" },
    });
  });

  it("runs the failed test once at each change of the group", () => {
    const passesAt = vi.fn<(sha: string) => boolean>(() => true);

    findChange(GROUP_OF_FIVE, FAILED, passesAt);

    expect(passesAt.mock.calls.map(([sha]) => sha).sort()).toEqual(ALL_SHAS);
  });

  it("says the cause is before the group when the test already fails at the oldest change", () => {
    expect(findChange(GROUP_OF_FIVE, FAILED, () => false)).toMatchObject({
      found: false,
      reason: expect.stringContaining(
        "already fails at the oldest change of the group, `commit-1`, so its cause is before the group",
      ),
    });
  });

  it("says no change is the cause when the test passes at every change", () => {
    expect(findChange(GROUP_OF_FIVE, FAILED, () => true)).toMatchObject({
      found: false,
      reason: expect.stringContaining("passes at every change of the group"),
    });
  });

  it("refuses an empty group, and says what to pass", () => {
    expect(() => findChange([], FAILED, () => true)).toThrow(
      "The group names no change. Pass the changes of the group, oldest first, each with the files it changes.",
    );
  });
});

describe("the worktree runner", () => {
  it("runs the test in its own worktree for each change, and removes each one after its run", () => {
    const host = mockHost(true);

    findChange(GROUP_OF_FIVE, FAILED, worktreeTest(host, SCRATCH, COMMAND));

    const shas = host.addWorktree.mock.calls.map(([sha]) => sha);
    const paths = host.addWorktree.mock.calls.map(([, path]) => path);
    expect(shas.sort()).toEqual(ALL_SHAS);
    expect(new Set(paths).size).toBe(ALL_SHAS.length);
    expect(paths.every((path) => path.startsWith(SCRATCH))).toBe(true);
    expect(host.removeWorktree.mock.calls.map(([path]) => path)).toEqual(paths);
  });

  it("removes the worktree of a change whose test fails", () => {
    const host = mockHost(false);

    findChange(GROUP_OF_FIVE, FAILED, worktreeTest(host, SCRATCH, COMMAND));

    expect(host.removeWorktree).toHaveBeenCalledTimes(ALL_SHAS.length);
  });

  it("clears what a stopped run left at the same path, before it adds a worktree", () => {
    const host = mockHost(true);

    worktreeTest(host, SCRATCH, COMMAND)("commit-1");

    expect(host.clearLeftover.mock.invocationCallOrder[0]).toBeLessThan(
      host.addWorktree.mock.invocationCallOrder[0] ?? Number.NaN,
    );
  });

  it("clears the leftover of the same change again before each run", () => {
    const host = mockHost(true);
    const passesAt = worktreeTest(host, SCRATCH, COMMAND);

    passesAt("commit-1");
    passesAt("commit-1");

    expect(host.clearLeftover.mock.calls).toEqual([
      [`${SCRATCH}/suspect-commit-1`],
      [`${SCRATCH}/suspect-commit-1`],
    ]);
  });

  it("keeps the test error when removing the worktree also fails", () => {
    const host = mockHost(true);
    host.runTest.mockImplementation(() => {
      throw new Error("the test run broke");
    });
    host.removeWorktree.mockImplementation(() => {
      throw new Error("the removal broke");
    });

    expect(() => worktreeTest(host, SCRATCH, COMMAND)("commit-1")).toThrow(
      "the test run broke",
    );
  });

  it("reports a removal error when the test passed but the worktree stayed", () => {
    const host = mockHost(true);
    host.removeWorktree.mockImplementation(() => {
      throw new Error("the removal broke");
    });

    expect(() => worktreeTest(host, SCRATCH, COMMAND)("commit-1")).toThrow(
      "the removal broke",
    );
  });

  it("refuses an empty test command, and says what to pass", () => {
    expect(() => worktreeTest(mockHost(true), SCRATCH, [])).toThrow(
      "The test command is empty. Pass the command that runs the failed test, such as `mise run test-related <file>`.",
    );
  });
});

describe("the git worktree host: test runs", () => {
  it("refuses a test command that cannot start, and names the command and the path", () => {
    vi.mocked(spawnSync).mockReturnValue({
      error: new Error("spawn mise ENOENT"),
    } as never);

    expect(() =>
      gitWorktreeHost("/repo").runTest(
        "/repo/.kore/tmp/suspect-commit-1",
        COMMAND,
      ),
    ).toThrow(
      "The test command `mise run test-related tools/harness/src/flow/index.spec.ts` could not start in `/repo/.kore/tmp/suspect-commit-1`: spawn mise ENOENT.",
    );
  });

  it("refuses a run that exits with any code but 0 or 1, and keeps its output", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: 127,
      signal: null,
      stdout: "",
      stderr: "mise: command not found\n",
    } as never);

    expect(() =>
      gitWorktreeHost("/repo").runTest(
        "/repo/.kore/tmp/suspect-commit-1",
        COMMAND,
      ),
    ).toThrow(
      "exited with 127 in `/repo/.kore/tmp/suspect-commit-1`, which is neither a pass nor a failed test. Fix the command or its setup. Its output: mise: command not found",
    );
  });

  it("runs the command with the worktree of the change as its folder", () => {
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);

    gitWorktreeHost("/repo").runTest(
      "/repo/.kore/tmp/suspect-commit-1",
      COMMAND,
    );

    expect(spawnSync).toHaveBeenCalledWith(
      "mise",
      ["run", "test-related", FAILED.file],
      expect.objectContaining({ cwd: "/repo/.kore/tmp/suspect-commit-1" }),
    );
  });
});

describe("the git worktree host: test verdicts", () => {
  it("refuses a test run that a signal stopped, and names the signal", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: null,
      signal: "SIGKILL",
    } as never);

    expect(() =>
      gitWorktreeHost("/repo").runTest(
        "/repo/.kore/tmp/suspect-commit-1",
        COMMAND,
      ),
    ).toThrow(
      "The test command `mise run test-related tools/harness/src/flow/index.spec.ts` was stopped by signal SIGKILL in `/repo/.kore/tmp/suspect-commit-1`.",
    );
  });

  it("counts a run that exits 0 as a pass", () => {
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);

    expect(
      gitWorktreeHost("/repo").runTest(
        "/repo/.kore/tmp/suspect-commit-1",
        COMMAND,
      ),
    ).toBe(true);
  });

  it("counts a run that exits 1 as a red test, not as a stopped run", () => {
    vi.mocked(spawnSync).mockReturnValue({ status: 1, signal: null } as never);

    expect(
      gitWorktreeHost("/repo").runTest(
        "/repo/.kore/tmp/suspect-commit-1",
        COMMAND,
      ),
    ).toBe(false);
  });
});

describe("the git worktree host: worktrees", () => {
  it("removes the leftover folder and prunes git's record of it", () => {
    gitWorktreeHost("/repo").clearLeftover("/repo/.kore/tmp/suspect-commit-1");

    expect(spawnSync).toHaveBeenCalledWith(
      "git",
      [
        "worktree",
        "remove",
        "--force",
        "--force",
        "/repo/.kore/tmp/suspect-commit-1",
      ],
      expect.objectContaining({ cwd: "/repo" }),
    );
    expect(rmSync).toHaveBeenCalledWith("/repo/.kore/tmp/suspect-commit-1", {
      recursive: true,
      force: true,
    });
    expect(execFileSync).toHaveBeenCalledWith(
      "git",
      ["worktree", "prune"],
      expect.objectContaining({ cwd: "/repo" }),
    );
  });

  it("names the folder and the fix when a leftover cannot be cleared", () => {
    vi.mocked(rmSync).mockImplementation(() => {
      throw new Error("EBUSY");
    });

    expect(() =>
      gitWorktreeHost("/repo").clearLeftover(
        "/repo/.kore/tmp/suspect-commit-9",
      ),
    ).toThrow(
      "Could not clear the leftover worktree at `/repo/.kore/tmp/suspect-commit-9`. EBUSY Delete `/repo/.kore/tmp/suspect-commit-9` and run `git worktree prune` in `/repo`.",
    );
  });

  it("names the path and the fix when git cannot remove a worktree", () => {
    vi.mocked(execFileSync).mockImplementation(() => {
      throw Object.assign(new Error("git failed"), {
        stderr: Buffer.from("fatal: is dirty\n"),
      });
    });

    expect(() =>
      gitWorktreeHost("/repo").removeWorktree(
        "/repo/.kore/tmp/suspect-commit-9",
      ),
    ).toThrow(
      "Could not remove the worktree at `/repo/.kore/tmp/suspect-commit-9`. fatal: is dirty Remove it with `git worktree remove --force /repo/.kore/tmp/suspect-commit-9`.",
    );
  });

  it("names the change and the path when git cannot add its worktree", () => {
    vi.mocked(execFileSync).mockImplementation(() => {
      throw Object.assign(new Error("git failed"), {
        stderr: Buffer.from("fatal: invalid reference: commit-9\n"),
      });
    });

    expect(() =>
      gitWorktreeHost("/repo").addWorktree(
        "commit-9",
        "/repo/.kore/tmp/suspect-commit-9",
      ),
    ).toThrow(
      "Could not add a worktree of `commit-9` at `/repo/.kore/tmp/suspect-commit-9`. fatal: invalid reference: commit-9",
    );
  });
});
