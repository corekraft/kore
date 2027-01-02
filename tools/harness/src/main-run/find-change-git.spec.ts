import { execFileSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gitWorktreeHost } from "./find-change.js";

vi.mock("node:child_process", () => ({
  execFileSync: vi.fn(),
  spawnSync: vi.fn(),
}));

vi.mock("node:fs", () => ({
  rmSync: vi.fn(),
}));

const FAILED = { file: "tools/harness/src/flow/index.spec.ts" };
const COMMAND = ["mise", "run", "test-related", FAILED.file];
const PATH = "/repo/.kore/tmp/suspect-commit-1";
const RED_RUN_NOTE = `which is neither a pass nor a red run of \`${FAILED.file}\``;

function runTest() {
  return gitWorktreeHost("/repo").runTest(PATH, COMMAND, FAILED);
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("the git worktree host: test runs", () => {
  it("refuses a test command that cannot start, and names the command and the path", () => {
    vi.mocked(spawnSync).mockReturnValue({
      error: new Error("spawn mise ENOENT"),
    } as never);

    expect(runTest).toThrow(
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

    expect(runTest).toThrow(
      `exited with 127 in \`${PATH}\`, ${RED_RUN_NOTE}. A run is red only when its exit is 1 and its output shows a test of \`${FAILED.file}\` failing. Fix the command or its setup. Its output: mise: command not found`,
    );
  });

  it("runs the command with the worktree of the change as its folder", () => {
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);

    runTest();

    expect(spawnSync).toHaveBeenCalledWith(
      "mise",
      ["run", "test-related", FAILED.file],
      expect.objectContaining({ cwd: PATH }),
    );
  });
});

describe("the git worktree host: test verdicts", () => {
  it("refuses a test run that a signal stopped, and names the signal", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: null,
      signal: "SIGKILL",
    } as never);

    expect(runTest).toThrow(
      "The test command `mise run test-related tools/harness/src/flow/index.spec.ts` was stopped by signal SIGKILL in `/repo/.kore/tmp/suspect-commit-1`.",
    );
  });

  it("counts a run that exits 0 as a pass", () => {
    vi.mocked(spawnSync).mockReturnValue({ status: 0, signal: null } as never);

    expect(runTest()).toBe(true);
  });

  it("counts a run that exits 1 as a red test when its output shows a test of the named file failing", () => {
    vi.mocked(spawnSync).mockReturnValue({
      status: 1,
      signal: null,
      stdout: ` FAIL  ${FAILED.file} > flow > runs the flow\n`,
      stderr: "",
    } as never);

    expect(runTest()).toBe(false);
  });

  it.each([
    [
      "an import error, where the file fails before any test runs",
      `FAIL  ${FAILED.file} [ ${FAILED.file} ]\nError: Cannot find module 'zod'`,
    ],
    [
      "a failure of another file",
      " FAIL  tools/harness/src/ledger/index.spec.ts > ledger > runs\n",
    ],
    ["no output at all", ""],
  ])("refuses an exit 1 with %s, and keeps its output", (_, stdout) => {
    vi.mocked(spawnSync).mockReturnValue({
      status: 1,
      signal: null,
      stdout,
      stderr: "",
    } as never);

    expect(runTest).toThrow(`exited with 1 in \`${PATH}\`, ${RED_RUN_NOTE}`);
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
