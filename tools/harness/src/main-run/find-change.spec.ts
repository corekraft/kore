import { beforeEach, describe, expect, it, vi } from "vitest";
import { findChange, type WorktreeHost, worktreeTest } from "./find-change.js";
import type { GroupChange } from "./suspects.js";

const FAILED = { file: "tools/harness/src/flow/index.spec.ts" };
const CODE = "tools/harness/src/ledger/index.ts";
const SCRATCH = "/repo/.kore/tmp";
const COMMAND = ["mise", "run", "test-related", FAILED.file];

function groupWithResults(results: string) {
  const group: GroupChange[] = results.split("").map((_, index) => ({
    sha: `commit-${index + 1}`,
    files: [CODE],
  }));
  const passesAt = (sha: string) =>
    results.charAt(Number(sha.replace("commit-", "")) - 1) === "P";
  return { group, passesAt };
}

const GROUP_OF_FIVE = groupWithResults("PPPPP").group;
const ALL_SHAS = GROUP_OF_FIVE.map(({ sha }) => sha);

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
  it.each([
    ["PPFFF", "commit-3"],
    ["PFPF", "commit-4"],
  ])("names the change after the last pass in %s", (results, sha) => {
    const { group, passesAt } = groupWithResults(results);

    expect(findChange(group, FAILED, passesAt)).toMatchObject({
      found: true,
      cause: { sha },
    });
  });

  it.each([
    ["PFP", "commit-3"],
    ["PPPPP", "commit-5"],
  ])("refuses a group whose newest change passes, as in %s", (results, sha) => {
    const { group, passesAt } = groupWithResults(results);

    expect(findChange(group, FAILED, passesAt)).toMatchObject({
      found: false,
      reason: expect.stringContaining(
        `passes at the newest change of the group, \`${sha}\``,
      ),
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

  it("refuses an empty group, and says what to pass", () => {
    expect(() => findChange([], FAILED, () => true)).toThrow(
      "The group names no change. Pass the changes of the group, oldest first, each with the files it changes.",
    );
  });
});

describe("the worktree runner", () => {
  it("runs the test in its own worktree for each change, and removes each one after its run", () => {
    const host = mockHost(true);

    findChange(
      GROUP_OF_FIVE,
      FAILED,
      worktreeTest(host, SCRATCH, COMMAND, FAILED),
    );

    const shas = host.addWorktree.mock.calls.map(([sha]) => sha);
    const paths = host.addWorktree.mock.calls.map(([, path]) => path);
    expect(shas.sort()).toEqual(ALL_SHAS);
    expect(new Set(paths).size).toBe(ALL_SHAS.length);
    expect(paths.every((path) => path.startsWith(SCRATCH))).toBe(true);
    expect(host.removeWorktree.mock.calls.map(([path]) => path)).toEqual(paths);
  });

  it("removes the worktree of a change whose test fails", () => {
    const host = mockHost(false);

    findChange(
      GROUP_OF_FIVE,
      FAILED,
      worktreeTest(host, SCRATCH, COMMAND, FAILED),
    );

    expect(host.removeWorktree).toHaveBeenCalledTimes(ALL_SHAS.length);
  });
});

describe("the worktree runner when a step fails", () => {
  it("refuses a change whose worktree cannot be set up, and runs no test", () => {
    const host = mockHost(true);
    host.addWorktree.mockImplementation(() => {
      throw new Error("the path is not free");
    });

    expect(() =>
      worktreeTest(host, SCRATCH, COMMAND, FAILED)("commit-1"),
    ).toThrow("the path is not free");
    expect(host.runTest).not.toHaveBeenCalled();
  });

  it("clears what a stopped run left at the same path, before it adds a worktree", () => {
    const host = mockHost(true);

    worktreeTest(host, SCRATCH, COMMAND, FAILED)("commit-1");

    expect(host.clearLeftover.mock.invocationCallOrder[0]).toBeLessThan(
      host.addWorktree.mock.invocationCallOrder[0] ?? Number.NaN,
    );
  });

  it("clears the leftover of the same change again before each run", () => {
    const host = mockHost(true);
    const passesAt = worktreeTest(host, SCRATCH, COMMAND, FAILED);

    passesAt("commit-1");
    passesAt("commit-1");

    expect(host.clearLeftover.mock.calls).toEqual([
      [`${SCRATCH}/suspect-commit-1`],
      [`${SCRATCH}/suspect-commit-1`],
    ]);
  });

  it("reports both the test error and the removal error when both fail", () => {
    const host = mockHost(true);
    host.runTest.mockImplementation(() => {
      throw new Error("the test run broke");
    });
    host.removeWorktree.mockImplementation(() => {
      throw new Error("the removal broke");
    });

    expect(() =>
      worktreeTest(host, SCRATCH, COMMAND, FAILED)("commit-1"),
    ).toThrow(/the test run broke[\s\S]*the removal broke/);
  });

  it("reports a removal error when the test passed but the worktree stayed", () => {
    const host = mockHost(true);
    host.removeWorktree.mockImplementation(() => {
      throw new Error("the removal broke");
    });

    expect(() =>
      worktreeTest(host, SCRATCH, COMMAND, FAILED)("commit-1"),
    ).toThrow("the removal broke");
  });

  it("refuses an empty test command, and says what to pass", () => {
    expect(() => worktreeTest(mockHost(true), SCRATCH, [], FAILED)).toThrow(
      "The test command is empty. Pass the command that runs the failed test, such as `mise run test-related <file>`.",
    );
  });
});
