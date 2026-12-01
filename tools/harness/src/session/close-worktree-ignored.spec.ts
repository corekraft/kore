import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { checkMergedWorktree } from "./close-worktree.js";
import { failed, fakeRunner, ok } from "./close-support.js";
import { describeFailure } from "./describe-failure.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));

const worktree = { path: "/main/.claude/worktrees/x", branch: "feat/x" };
const MAIN = "/main";
const GH = [
  "pr",
  "list",
  "--head",
  "feat/x",
  "--state",
  "merged",
  "--json",
  "number,headRefOid",
];
const REV = ["rev-parse", "HEAD"];
const STATUS = ["status", "--porcelain", "--ignored"];
const EXPAND = (dir: string) => [...STATUS, "-uall", "--", dir];
const MERGED_AT = "abc123";

/** A fake runner: a merged PR at a clean HEAD, the given status, and the given listing of an ignored directory. */
function runnerWith(status: string, listed: Partial<RunResult> = ok("")) {
  return fakeRunner((command, args) => {
    if (command === "gh") {
      return ok(`[{"number":12,"headRefOid":"${MERGED_AT}"}]`);
    }
    if (args[0] === "rev-parse") {
      return ok(`${MERGED_AT}\n`);
    }
    if (args.includes("-uall")) {
      return listed;
    }
    return ok(status);
  });
}

/** The arguments of each `run` call, in order: the list a test asserts on. */
const argsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => call[1]);

const checkIt = (fake: ReturnType<typeof runnerWith>) =>
  checkMergedWorktree(fake.runner, worktree, MAIN);

beforeEach(() => {
  vi.mocked(describeFailure).mockReturnValue("git said no");
});

describe("checkMergedWorktree treats build outputs and dependency directories as deletable ignored paths", () => {
  it.each([
    [
      "build outputs, node_modules and dist directories",
      "!! skills/bin/\n!! tools/harness/node_modules/\n!! tools/kore/dist/\n",
      "!! skills/bin/harness.mjs\n!! skills/bin/hook-client.mjs\n!! skills/bin/harness.mjs.1.tmp\n",
    ],
    [
      "a collapsed directory whose files are all under node_modules or dist",
      "!! tools/\n",
      "!! tools/harness/node_modules/x/i.js\n!! tools/kore/dist/a.js\n",
    ],
  ])(
    "returns mergeable for a worktree whose ignored entries are only %s",
    async (_, status, listed) => {
      const fake = runnerWith(status, ok(listed));
      expect(await checkIt(fake)).toBe("mergeable");
    },
  );
});

describe("checkMergedWorktree keeps a worktree whose ignored file is not on the deletable list, naming that file", () => {
  it.each([
    [
      "a file named dist, since only a directory of that name is deletable",
      "!! dist\n",
      "",
      "dist",
    ],
    [
      "a non-build file under skills/bin",
      "!! skills/bin/\n",
      "!! skills/bin/harness.mjs\n!! skills/bin/secret.key\n",
      "skills/bin/secret.key",
    ],
    [
      "a directory off the list, by its first file",
      "!! tools/kore/.husky/_/\n",
      "!! tools/kore/.husky/_/husky.sh\n",
      "tools/kore/.husky/_/husky.sh",
    ],
  ])("keeps the worktree for %s", async (_, status, listed, file) => {
    const fake = runnerWith(status, ok(listed));
    expect(await checkIt(fake)).toEqual({
      cause: `worktree /main/.claude/worktrees/x holds ignored file ${file}, which is not deletable.`,
      fix: "Delete it or move it out of the worktree.",
    });
  });

  it("says to fix the worktree when its ignored files cannot be listed", async () => {
    vi.mocked(describeFailure).mockReturnValue("boom");
    const fake = runnerWith("!! skills/bin/\n", failed("boom"));
    expect(await checkIt(fake)).toEqual({
      cause:
        "could not list the ignored files of skills/bin in worktree /main/.claude/worktrees/x: boom.",
      fix: "Fix the worktree at /main/.claude/worktrees/x.",
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS, EXPAND("skills/bin")]);
  });
});
