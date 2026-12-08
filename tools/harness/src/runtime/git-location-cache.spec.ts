import { describe, expect, it, vi } from "vitest";
import { GitLocationCache } from "./git-location-cache.js";
import type { RunResult, Runner } from "./runner.js";

const COMMON = ["rev-parse", "--path-format=absolute", "--git-common-dir"];
const TOPLEVEL = ["rev-parse", "--show-toplevel"];
const ok = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

function cacheWith(
  results: RunResult[] = [ok("/repo/.git\n")],
  env: Record<string, string | undefined> = {},
) {
  const queue = [...results];
  const run = vi.fn<Runner["run"]>(() =>
    Promise.resolve(queue.shift() ?? ok("/repo/.git\n")),
  );
  const inner = { run };
  const environment = { ...env };
  const cache = new GitLocationCache(inner, () => environment);
  return { inner, cache, environment };
}

describe("git location cache: what it answers from memory", () => {
  it("asks git once for the common directory of a checkout, and answers a repeat from memory", async () => {
    const { inner, cache } = cacheWith();
    const first = await cache.run("git", COMMON, { cwd: "/repo" });
    const second = await cache.run("git", COMMON, { cwd: "/repo" });
    expect(first).toEqual(ok("/repo/.git\n"));
    expect(second).toEqual(ok("/repo/.git\n"));
    expect(inner.run).toHaveBeenCalledTimes(1);
  });

  it("asks git once for the top level of a checkout", async () => {
    const { inner, cache } = cacheWith([ok("/repo\n")]);
    await cache.run("git", TOPLEVEL, { cwd: "/repo/docs" });
    await cache.run("git", TOPLEVEL, { cwd: "/repo/docs" });
    expect(inner.run).toHaveBeenCalledTimes(1);
  });

  it("shares one git call between requests that arrive before it answers", async () => {
    const { inner, cache } = cacheWith();
    await Promise.all([
      cache.run("git", COMMON, { cwd: "/repo" }),
      cache.run("git", COMMON, { cwd: "/repo" }),
    ]);
    expect(inner.run).toHaveBeenCalledTimes(1);
  });
});

describe("git location cache: what it always asks git", () => {
  it("asks again for another directory", async () => {
    const { inner, cache } = cacheWith();
    await cache.run("git", COMMON, { cwd: "/repo" });
    await cache.run("git", COMMON, { cwd: "/repo/.claude/worktrees/a" });
    expect(inner.run).toHaveBeenCalledTimes(2);
  });

  it("asks again after a failed answer, so a directory that becomes a checkout is found", async () => {
    const failed = { stdout: "", stderr: "not a git repository", code: 128 };
    const { inner, cache } = cacheWith([failed, ok("/repo/.git\n")]);
    expect(await cache.run("git", COMMON, { cwd: "/repo" })).toEqual(failed);
    expect(await cache.run("git", COMMON, { cwd: "/repo" })).toEqual(
      ok("/repo/.git\n"),
    );
    expect(inner.run).toHaveBeenCalledTimes(2);
  });

  it("asks again after the git call threw, and passes the error on", async () => {
    const { inner, cache } = cacheWith();
    const error = new Error("spawn git ENOENT");
    inner.run.mockRejectedValueOnce(error);
    await expect(cache.run("git", COMMON, { cwd: "/repo" })).rejects.toBe(
      error,
    );
    await cache.run("git", COMMON, { cwd: "/repo" });
    expect(inner.run).toHaveBeenCalledTimes(2);
  });

  it("passes every other command through unchanged, each time", async () => {
    const { inner, cache } = cacheWith();
    const options = { cwd: "/repo", input: "x" };
    await cache.run("git", ["status", "--porcelain"], options);
    await cache.run("git", ["status", "--porcelain"], options);
    await cache.run("gh", COMMON, { cwd: "/repo" });
    expect(inner.run).toHaveBeenCalledTimes(3);
    expect(inner.run).toHaveBeenNthCalledWith(
      1,
      "git",
      ["status", "--porcelain"],
      options,
    );
  });

  it("asks again when a git location variable differs, in the given or the process environment", async () => {
    const { inner, cache, environment } = cacheWith();
    await cache.run("git", COMMON, { cwd: "/repo" });
    environment["GIT_DIR"] = "/other/.git";
    await cache.run("git", COMMON, { cwd: "/repo" });
    await cache.run("git", COMMON, {
      cwd: "/repo",
      env: { GIT_COMMON_DIR: "/third" },
    });
    await cache.run("git", COMMON, {
      cwd: "/repo",
      env: { GIT_WORK_TREE: "/fourth" },
    });
    expect(inner.run).toHaveBeenCalledTimes(4);
  });

  it("keeps the options it was given for the git call it makes", async () => {
    const { inner, cache } = cacheWith();
    const options = { cwd: "/repo", env: { PATH: "/bin" } };
    await cache.run("git", COMMON, options);
    expect(inner.run).toHaveBeenCalledWith("git", COMMON, options);
  });
});
