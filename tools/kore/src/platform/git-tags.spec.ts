import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { tagGit } from "./git-tags.js";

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

function gitFailure(args: readonly string[]): CommandError {
  return new CommandError("git", args, {
    stdout: "",
    stderr: "fatal: no such tag",
    code: 128,
  });
}

test("a head that sits exactly on a release tag reports that tag", async () => {
  const { run, runner } = runnerAnswering(() => ({
    stdout: "v1.4.0\n",
    stderr: "",
    code: 0,
  }));
  expect(await tagGit(repository, runner).currentTag()).toBe("v1.4.0");
  expect(run).toHaveBeenCalledWith(
    "git",
    ["describe", "--tags", "--exact-match", "HEAD"],
    { cwd: "/repo", capture: true },
  );
});

test("a head that no tag names reports no tag, so the rollout records nothing", async () => {
  const { runner } = runnerAnswering((args) => gitFailure(args));
  expect(await tagGit(repository, runner).currentTag()).toBeUndefined();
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
    "git",
    ["show", "v1.4.0:infra/hosts/vps/roles/k3s/defaults/main.yaml"],
    { cwd: "/repo", capture: true },
  );
});

test("a tag or file that git cannot read reads as no file, so the gate can fall back to undefined", async () => {
  const { runner } = runnerAnswering((args) => gitFailure(args));
  expect(
    await tagGit(repository, runner).readAtTag(
      "v9.9.9",
      "infra/catalog/versions.yaml",
    ),
  ).toBeUndefined();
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
