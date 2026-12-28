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

describe("quick checks skip a prunable worktree, which no longer has a checkout", () => {
  const PRUNED =
    "worktree /repo\nHEAD 1111\nbranch refs/heads/main\n\nworktree /wt/gone\nHEAD 2222\nbranch refs/heads/gone-branch\nprunable gitdir file points to non-existent location\n";

  it("refuses a --head that only a prunable worktree lists, and names git worktree prune before git worktree add", async () => {
    const { context, run } = contextWith(
      [],
      {
        "git worktree list --porcelain": {
          code: 0,
          stdout: PRUNED,
          stderr: "",
        },
      },
      [],
      { head: "gone-branch" },
    );
    const refusal = await runQuickChecks(context, VALID_BODY).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain(
      "Run `git worktree prune`, then check it out with `git worktree add <dir> gone-branch`",
    );
    expect(run.mock.calls.some(([, args]) => args[0] === "diff")).toBe(false);
  });
});

describe("quick checks name the checkout and the --head rerun in each repair of a named --head", () => {
  it("names the holder checkout and the --head rerun in a format refusal, so the repair runs in that checkout", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith(
      [file],
      {
        "git worktree list --porcelain": WORKTREES,
        [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
          code: 1,
          stdout: "",
          stderr: `[warn] ${file}`,
        },
      },
      [],
      { head: "other-branch" },
    );
    const refusal = await runQuickChecks(context, VALID_BODY).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain("In /wt/other, the checkout of other-branch");
    expect(refusal).toContain(
      "`mise run format tools/harness/src/cli/example.ts`",
    );
    expect(refusal).toContain("`harness pr open --head other-branch`");
  });

  it("names no checkout in a format refusal without --head, and reruns plain pr open", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith([file], {
      [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
        code: 1,
        stdout: "",
        stderr: `[warn] ${file}`,
      },
    });
    const refusal = await runQuickChecks(context, VALID_BODY).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).not.toContain("In /");
    expect(refusal).toContain("then rerun `harness pr open`");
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

  it("names the test-related command that failed, its output, and the step the output names, not only the tests", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context } = contextWith([spec], {
      [`mise run test-related ${spec}`]: {
        code: 1,
        stdout: "FAIL example > refuses a missing flag",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "`mise run test-related tools/harness/src/cli/example.spec.ts` failed, with this output: FAIL example > refuses a missing flag",
    );
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "Fix the step that the output names (a test, the type check or the lint)",
    );
  });

  it("says that mise could not start, when the runner cannot spawn mise at all", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context } = contextWith([spec], {
      [`mise run test-related ${spec}`]: {
        code: 127,
        stdout: "",
        stderr: "spawn mise ENOENT",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "mise could not start",
    );
  });

  it("says a command was not found and names npm ci in the checkout, when mise starts but a command it runs is missing", async () => {
    const spec = "tools/harness/src/cli/example.spec.ts";
    const { context } = contextWith([spec], {
      [`mise run test-related ${spec}`]: {
        code: 127,
        stdout: "",
        stderr: "sh: 1: tsc: not found",
      },
    });
    const refusal = await runQuickChecks(context, VALID_BODY).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain("a command it runs was not found");
    expect(refusal).toContain("`npm ci --prefix tools/harness`");
    expect(refusal).toContain("`npm ci --prefix tools/kore`");
    expect(refusal).not.toContain("mise could not start");
  });
});

describe("quick checks skip the tests of a change with no changed unit spec", () => {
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

  it("runs no test for a changed integration spec, which the unit run does not cover, in either package", async () => {
    const harness = "tools/harness/integration/example.spec.ts";
    const kore = "tools/kore/integration/example.spec.ts";
    const { context, run } = contextWith([harness, kore], {});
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
