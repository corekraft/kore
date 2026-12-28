import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY, WORKTREES } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

describe("quick checks read the checkout that holds a named --head branch", () => {
  it("checks the checkout that holds the named --head branch, not the current one", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context, run } = contextWith(
      [file],
      { "git worktree list --porcelain": WORKTREES },
      [],
      { head: "other-branch" },
    );
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "tools/kore/node_modules/.bin/prettier",
      ["--check", file],
      { cwd: "/wt/other" },
    ]);
  });

  it("refuses a named --head that no checkout holds, and names the command that checks it out", async () => {
    const { context } = contextWith(
      [],
      { "git worktree list --porcelain": WORKTREES },
      [],
      { head: "lost-branch" },
    );
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "git worktree add <dir> lost-branch",
    );
  });

  it("says that git could not list the worktrees, when git fails", async () => {
    const { context } = contextWith(
      [],
      {
        "git worktree list --porcelain": {
          code: 128,
          stdout: "",
          stderr: "not a git repository",
        },
      },
      [],
      { head: "other-branch" },
    );
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "git could not list the worktrees",
    );
  });
});

describe("quick checks run the related tests of the changed specs", () => {
  it("runs the related tests of the changed spec files, and no other file", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context, run } = contextWith(
      [spec, "tools/harness/src/cli/example.ts"],
      {},
    );
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "test-related", spec],
      { cwd: "/repo" },
    ]);
  });

  it("refuses a changed spec whose tests fail, with the failing output and the rerun", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context } = contextWith([spec], {
      [`mise run test-related ${spec}`]: {
        code: 1,
        stdout: "FAIL example > refuses a missing flag",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "FAIL example > refuses a missing flag",
    );
  });

  it("says that mise could not start, when the tests cannot run at all", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context } = contextWith([spec], {
      [`mise run test-related ${spec}`]: {
        code: 127,
        stdout: "",
        stderr: "mise: command not found",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "Install mise",
    );
  });

  it("runs no test when the change names no spec file", async () => {
    const { context, run } = contextWith(
      ["tools/harness/src/cli/example.ts"],
      {},
    );
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls.filter(([command]) => command === "mise")).toEqual(
      [],
    );
  });

  it("runs no test for a changed live spec, which needs a cluster", async () => {
    const live = "tools/kore/integration/example.live.spec.ts";
    const { context, run } = contextWith([live], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls.filter(([command]) => command === "mise")).toEqual(
      [],
    );
  });
});
