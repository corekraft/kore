import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { tagGit } from "./git-tags.js";

const GIT = "git";
const repository = { root: "/repo" } as unknown as Repository;

function runnerAnswering(
  answer: (args: readonly string[]) => RunResult | Error,
) {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    const result = answer(args);
    if (result instanceof Error) {
      throw result;
    }
    return result;
  });
  return { run, runner: { run } as unknown as Runner };
}

function gitFailure(
  args: readonly string[],
  stderr = "fatal: invalid object name 'v9.9.9'.",
): CommandError {
  return new CommandError(GIT, args, { stdout: "", stderr, code: 128 });
}

test("a head that sits exactly on a release tag reports that tag", async () => {
  const { run, runner } = runnerAnswering(() => ({
    stdout: "v1.4.0\n",
    stderr: "",
    code: 0,
  }));
  expect(await tagGit(repository, runner).currentTag()).toBe("v1.4.0");
  expect(run).toHaveBeenCalledWith(
    GIT,
    ["describe", "--tags", "--exact-match", "HEAD"],
    { cwd: "/repo", capture: true },
  );
});

test("a head that no tag names reports no tag, so the rollout records nothing", async () => {
  const { runner } = runnerAnswering((args) =>
    gitFailure(args, "fatal: no tag exactly matches 'abc1234'."),
  );
  expect(await tagGit(repository, runner).currentTag()).toBeUndefined();
});

test("a git failure that is not a missing tag, such as a broken checkout, is rethrown with its cause and the fix", async () => {
  const { runner } = runnerAnswering((args) =>
    gitFailure(args, "fatal: not a git repository (or any parent)"),
  );
  await expect(tagGit(repository, runner).currentTag()).rejects.toThrow(
    "not a git repository (or any parent). To fix: check that /repo is a git checkout",
  );
});

test("a file read at a tag returns the file text exactly as git prints it", async () => {
  const { run, runner } = runnerAnswering(() => ({
    stdout: "k3s_version: v1.37.2+k3s1\n",
    stderr: "",
    code: 0,
  }));
  expect(
    await tagGit(repository, runner).readAtTag(
      "v1.4.0",
      "infra/hosts/vps/roles/k3s/defaults/main.yaml",
    ),
  ).toBe("k3s_version: v1.37.2+k3s1\n");
  expect(run).toHaveBeenCalledWith(
    GIT,
    ["show", "v1.4.0:infra/hosts/vps/roles/k3s/defaults/main.yaml"],
    { cwd: "/repo", capture: true },
  );
});

test("a tag git does not know reads as no file, so the gate can fall back to undefined", async () => {
  const { runner } = runnerAnswering((args) => gitFailure(args));
  expect(
    await tagGit(repository, runner).readAtTag(
      "v9.9.9",
      "infra/catalog/versions.yaml",
    ),
  ).toBeUndefined();
});

test("a file that is absent at a tag reads as no file", async () => {
  const { runner } = runnerAnswering((args) =>
    gitFailure(
      args,
      "fatal: path 'infra/catalog/versions.yaml' does not exist in 'v1.4.0'",
    ),
  );
  expect(
    await tagGit(repository, runner).readAtTag(
      "v1.4.0",
      "infra/catalog/versions.yaml",
    ),
  ).toBeUndefined();
});

test("a git read that fails for another reason is rethrown, not read as no file", async () => {
  const { runner } = runnerAnswering((args) =>
    gitFailure(
      args,
      "fatal: unable to read object database: permission denied",
    ),
  );
  await expect(
    tagGit(repository, runner).readAtTag(
      "v1.4.0",
      "infra/catalog/versions.yaml",
    ),
  ).rejects.toThrow("permission denied");
});

test("a tree with no changes reads as clean", async () => {
  const { run, runner } = runnerAnswering(() => ({
    stdout: "",
    stderr: "",
    code: 0,
  }));
  expect(await tagGit(repository, runner).treeClean()).toBe(true);
  expect(run).toHaveBeenCalledWith(GIT, ["status", "--porcelain"], {
    cwd: "/repo",
    capture: true,
  });
});

test("a tree with uncommitted changes reads as dirty", async () => {
  const { runner } = runnerAnswering(() => ({
    stdout: " M infra/catalog/versions.yaml\n",
    stderr: "",
    code: 0,
  }));
  expect(await tagGit(repository, runner).treeClean()).toBe(false);
});

test("a tree git cannot read is rethrown with the cause and the fix, not read as clean", async () => {
  const { runner } = runnerAnswering((args) =>
    gitFailure(args, "fatal: not a git repository (or any parent)"),
  );
  await expect(tagGit(repository, runner).treeClean()).rejects.toThrow(
    "not a git repository",
  );
});

test("a failure that is not git's own exit is rethrown, not read as no file", async () => {
  const error = new Error("spawn git ENOENT");
  const { runner } = runnerAnswering(() => error);
  await expect(
    tagGit(repository, runner).readAtTag(
      "v1.4.0",
      "infra/catalog/versions.yaml",
    ),
  ).rejects.toBe(error);
});
