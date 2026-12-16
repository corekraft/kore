import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { safetyPatternFailures } from "./app-eval.js";
import { gitAppSource } from "./app-source.js";
import {
  checkPullRequestPattern,
  identitySourceFlag,
  squashMessage,
} from "./pull-request-pattern.js";

vi.mock("./app-eval.js");
vi.mock("./app-source.js");

const base = "1111111111111111111111111111111111111111";
const head = "2222222222222222222222222222222222222222";
const squash = "3333333333333333333333333333333333333333";
const worktree = "/scratch/squash";
const overlay = "infra/environments/vps/environment.yaml";

function fakeRunner() {
  const calls: { args: string[]; input?: string; author?: string }[] = [];
  const runner: Runner = {
    run: vi.fn(async (_command, args, options) => {
      calls.push({
        args: [...args],
        input: options?.input,
        author: options?.env?.GIT_AUTHOR_NAME,
      });
      const log = args.includes("log")
        ? "first\n\nSafety-pattern: no-behaviour-change\n\0\n\0second\n\0"
        : "";
      const tree = args.includes("commit-tree") ? `${squash}\n` : "";
      return { stdout: log || tree, stderr: "", code: 0 };
    }),
  };
  return { runner, calls };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(gitAppSource).mockReturnValue({} as never);
  vi.mocked(safetyPatternFailures).mockResolvedValue([]);
});

test("squashMessage keeps the title and the body of each commit in order, and drops empty bodies", () => {
  expect(
    squashMessage("fix: change the greeting", [
      "first\n\nSafety-pattern: x\n",
      "\n",
      "second\n",
    ]),
  ).toBe("fix: change the greeting\n\nfirst\n\nSafety-pattern: x\n\nsecond\n");
});

test("identitySourceFlag reads the boolean that features.app-eval-identity-source holds", () => {
  expect(
    identitySourceFlag(
      '{"features": {"app-eval-identity-source": true}}',
      overlay,
    ),
  ).toBe(true);
  expect(
    identitySourceFlag(
      '{"features": {"app-eval-identity-source": false}}',
      overlay,
    ),
  ).toBe(false);
});

test("identitySourceFlag refuses an overlay without the flag, and names the flag and the file", () => {
  expect(() => identitySourceFlag('{"features": {}}', overlay)).toThrow(
    `features.app-eval-identity-source in ${overlay}`,
  );
});

test("checkPullRequestPattern commits the head tree on top of the base and checks that squash in the worktree", async () => {
  const { runner, calls } = fakeRunner();
  await checkPullRequestPattern({
    runner,
    dir: "/app",
    base,
    head,
    title: "fix: change the greeting",
    identitySource: true,
    worktree,
    readText: async () => undefined,
  });

  const commitTree = calls.find((call) => call.args.includes("commit-tree"));
  expect(commitTree?.args).toEqual([
    "-C",
    "/app",
    "commit-tree",
    `${head}^{tree}`,
    "-p",
    base,
  ]);
  expect(commitTree?.author).toBe("safety-pattern check");
  expect(commitTree?.input).toBe(
    "fix: change the greeting\n\nfirst\n\nSafety-pattern: no-behaviour-change\n\nsecond\n",
  );
  expect(
    calls.some(
      (call) =>
        call.args.join(" ") ===
        `-C /app worktree add --detach ${worktree} ${squash}`,
    ),
  ).toBe(true);
  expect(safetyPatternFailures).toHaveBeenCalledWith(expect.anything(), {
    identitySource: true,
  });
});

test("checkPullRequestPattern removes the worktree when the rule throws", async () => {
  const { runner, calls } = fakeRunner();
  vi.mocked(safetyPatternFailures).mockRejectedValue(new Error("rule broke"));

  await expect(
    checkPullRequestPattern({
      runner,
      dir: "/app",
      base,
      head,
      title: "fix: x",
      identitySource: false,
      worktree,
      readText: async () => undefined,
    }),
  ).rejects.toThrow("rule broke");
  expect(
    calls.some(
      (call) =>
        call.args.join(" ") === `-C /app worktree remove --force ${worktree}`,
    ),
  ).toBe(true);
});
