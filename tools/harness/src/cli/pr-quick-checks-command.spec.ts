import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { runQuickChecks } from "../quick-checks/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { quickChecksFlagOn } from "./pr-open-quick-checks.js";
import { fakeContext } from "./command-support.js";
import { prQuickChecksRun } from "./pr-quick-checks-command.js";

vi.mock("../quick-checks/index.js", () => ({
  runQuickChecks:
    vi.fn<
      (
        context: CommandContext,
        body: string | undefined,
        rerun?: string,
      ) => Promise<void>
    >(),
}));
vi.mock("./pr-open-quick-checks.js", () => ({
  quickChecksFlagOn:
    vi.fn<(context: CommandContext, command?: string) => Promise<boolean>>(),
}));

const BODY = "Summary.\n\nSafety pattern: no-behaviour-change\n";
const OPEN_VIEW = JSON.stringify({ body: BODY, state: "OPEN" });

function fixture(
  answer: { code: number; stdout: string; stderr: string } = {
    code: 0,
    stdout: OPEN_VIEW,
    stderr: "",
  },
  options: Record<string, string | boolean> = {},
) {
  const run = vi.fn<Runner["run"]>(async () => answer);
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const { deps } = fakeContext();
  const context: CommandContext = {
    json: false,
    options,
    deps: {
      ...deps,
      runner: { run },
      root: () => Promise.resolve("/repo"),
      cwd: "/repo",
      stdout,
      stderr,
    },
  };
  return { context, run, stderr };
}

beforeEach(() => {
  vi.mocked(quickChecksFlagOn).mockReset();
  vi.mocked(quickChecksFlagOn).mockResolvedValue(true);
  vi.mocked(runQuickChecks).mockReset();
  vi.mocked(runQuickChecks).mockResolvedValue(undefined);
});

describe("harness pr quick-checks checks the open pull request before a later push", () => {
  it("runs the quick checks of the open pull request's body in the current checkout", async () => {
    const { context, run } = fixture();
    expect(await prQuickChecksRun(context)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "--json", "body,state"],
      { cwd: "/repo" },
    );
    expect(quickChecksFlagOn).toHaveBeenCalledWith(context, "pr quick-checks");
    expect(runQuickChecks).toHaveBeenCalledWith(
      context,
      BODY,
      "harness pr quick-checks",
    );
  });

  it("checks the open pull request of the branch --head names in the checkout that holds it", async () => {
    const { context, run } = fixture(undefined, { head: "other-branch" });
    expect(await prQuickChecksRun(context)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "other-branch", "--json", "body,state"],
      { cwd: "/repo" },
    );
    expect(runQuickChecks).toHaveBeenCalledWith(
      context,
      BODY,
      "harness pr quick-checks",
    );
    expect(context.options["head"]).toBe("other-branch");
  });

  it("does nothing, and reads no pull request, while the pr-open-quick-checks flag is off", async () => {
    vi.mocked(quickChecksFlagOn).mockResolvedValue(false);
    const { context, run } = fixture();
    expect(await prQuickChecksRun(context)).toBe(0);
    expect(run).not.toHaveBeenCalled();
    expect(runQuickChecks).not.toHaveBeenCalled();
  });

  it("exits 0 and checks nothing when the branch has no pull request", async () => {
    const { context, stderr } = fixture({
      code: 1,
      stdout: "",
      stderr: 'no pull requests found for branch "feature"\n',
    });
    expect(await prQuickChecksRun(context)).toBe(0);
    expect(runQuickChecks).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  });

  it("exits 0 and checks nothing when the branch's pull request is not open", async () => {
    const { context, stderr } = fixture({
      code: 0,
      stdout: JSON.stringify({ body: BODY, state: "MERGED" }),
      stderr: "",
    });
    expect(await prQuickChecksRun(context)).toBe(0);
    expect(runQuickChecks).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  });
});

describe("harness pr quick-checks refuses a later push whose check fails", () => {
  it("prints the check's repair and exits 1 when a quick check fails", async () => {
    const repair =
      "The branch conflicts with origin/main in notes/a.txt. Run `git merge origin/main`, fix the conflicts in those files, commit and push, then rerun `harness pr quick-checks`.";
    vi.mocked(runQuickChecks).mockRejectedValue(new JudgeError(repair));
    const { context, stderr } = fixture();
    expect(await prQuickChecksRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(`${repair}\n`);
  });

  it("refuses a failed gh read with the auth check and the rerun, and exits 1", async () => {
    const { context, stderr } = fixture({
      code: 1,
      stdout: "",
      stderr: "HTTP 401: Bad credentials\n",
    });
    expect(await prQuickChecksRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "gh pr view failed for the current branch: HTTP 401: Bad credentials. Check `gh auth status`, then rerun `harness pr quick-checks`.\n",
    );
    expect(runQuickChecks).not.toHaveBeenCalled();
  });

  it("refuses unreadable gh output with the auth check and the rerun, and exits 1", async () => {
    const { context, stderr } = fixture({
      code: 0,
      stdout: "not json",
      stderr: "",
    });
    expect(await prQuickChecksRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "gh returned unreadable output for the current branch's pull request. Check `gh auth status`, then rerun `harness pr quick-checks`.\n",
    );
    expect(runQuickChecks).not.toHaveBeenCalled();
  });

  it("refuses a failed gh read of a named branch with that branch's rerun, and exits 1", async () => {
    const { context, stderr } = fixture(
      {
        code: 1,
        stdout: "",
        stderr: "HTTP 401: Bad credentials\n",
      },
      { head: "other-branch" },
    );
    expect(await prQuickChecksRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "gh pr view failed for branch `other-branch`: HTTP 401: Bad credentials. Check `gh auth status`, then rerun `harness pr quick-checks --head other-branch`.\n",
    );
    expect(runQuickChecks).not.toHaveBeenCalled();
  });
});
