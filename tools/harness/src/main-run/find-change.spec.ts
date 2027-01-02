import { execFileSync, spawnSync } from "node:child_process";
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

  it("refuses an empty test command, and says what to pass", () => {
    expect(() => worktreeTest(mockHost(true), SCRATCH, [])).toThrow(
      "The test command is empty. Pass the command that runs the failed test, such as `mise run test-related <file>`.",
    );
  });
});

describe("the git worktree host", () => {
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
      "The test command `mise run test-related tools/harness/src/flow/index.spec.ts` could not start in `/repo/.kore/tmp/suspect-commit-1`.",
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
