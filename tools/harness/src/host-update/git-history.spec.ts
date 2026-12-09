import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { listCommits, readChanges } from "./git-history.js";
import { HostUpdateReadError } from "./read-error.js";

const ROOT = "/repo";
const TASK = "infra/hosts/vps/roles/base/tasks/main.yaml";

type Answer = Partial<RunResult>;

const raw = (paths: string[], mode = "100644") =>
  paths.map((path) => `:000000 ${mode} 000 111 A\0${path}\0`).join("");

const resolves = (ref: string, sha: string): Record<string, Answer> => ({
  [`rev-parse --verify --end-of-options ${ref}^{commit}`]: {
    stdout: `${sha}\n`,
  },
});

function runnerWith(given: Record<string, Answer>) {
  const answers: Record<string, Answer> = {
    "rev-parse --is-shallow-repository": { stdout: "false\n" },
    ...resolves("origin/main", "b"),
    ...resolves("applied", "s"),
    "rev-list": { stdout: "a s\nb a\n" },
    "diff-tree": { stdout: raw([TASK]) },
    ...given,
  };
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    const key = args.join(" ");
    const hit = Object.entries(answers).find(([prefix]) =>
      key.startsWith(prefix),
    );
    if (hit === undefined) {
      throw new Error(`unexpected call: ${key}`);
    }
    return { stdout: "", stderr: "", code: 0, ...hit[1] };
  });
  return { run } satisfies Runner;
}

const list = (runner: Runner, since?: string) =>
  listCommits(
    runner,
    ROOT,
    since === undefined
      ? { main: "origin/main" }
      : { main: "origin/main", since },
  );

const changes = (runner: Runner, parents: string[] = ["s"]) =>
  readChanges(runner, ROOT, { sha: "a", parents });

const called = (runner: ReturnType<typeof runnerWith>, args: string[]) =>
  expect(runner.run).toHaveBeenCalledWith("git", args, { cwd: ROOT });

describe("listCommits", () => {
  it("lists main's first-parent commits from the applied commit, oldest first, with their parents", async () => {
    const runner = runnerWith({});
    await expect(list(runner, "applied")).resolves.toEqual([
      { sha: "a", parents: ["s"] },
      { sha: "b", parents: ["a"] },
    ]);
    called(runner, [
      "rev-list",
      "--first-parent",
      "--reverse",
      "--parents",
      "s..b",
    ]);
  });

  it("lists the whole first-parent history of main when no applied commit is given", async () => {
    const runner = runnerWith({ "rev-list": { stdout: "a\nb a side\n" } });
    await expect(list(runner)).resolves.toEqual([
      { sha: "a", parents: [] },
      { sha: "b", parents: ["a", "side"] },
    ]);
    called(runner, [
      "rev-list",
      "--first-parent",
      "--reverse",
      "--parents",
      "b",
    ]);
  });

  it("lists no commit when main is the applied commit", async () => {
    const runner = runnerWith({
      ...resolves("applied", "b"),
      "rev-list": { stdout: "" },
    });
    await expect(list(runner, "applied")).resolves.toEqual([]);
  });
});

describe("listCommits, a history it cannot read whole", () => {
  it("refuses a shallow clone, which hides the older commits of main", async () => {
    const runner = runnerWith({
      "rev-parse --is-shallow-repository": { stdout: "true\n" },
    });
    await expect(list(runner)).rejects.toThrow(
      /shallow.*git fetch --unshallow/,
    );
  });

  it.each([
    ["main has moved back behind the applied commit", ""],
    ["the applied commit is not on main's first-parent line", "b x\n"],
    ["the list stops before the head of main", "a s\n"],
    ["the list skips a commit", "a s\nb n\n"],
  ])("refuses when %s", async (_case, stdout) => {
    const runner = runnerWith({ "rev-list": { stdout } });
    await expect(list(runner, "applied")).rejects.toThrow(
      /does not run unbroken from applied to origin\/main.*Fetch origin/,
    );
  });

  it("refuses a history with no applied commit that does not start at a root commit", async () => {
    const runner = runnerWith({ "rev-list": { stdout: "b older\n" } });
    await expect(list(runner)).rejects.toThrow(
      /does not run unbroken from its root/,
    );
  });

  it("refuses an applied commit that names no commit, an empty one included, before it lists a range", async () => {
    const runner = runnerWith({
      "rev-parse --verify --end-of-options ^{commit}": {
        code: 128,
        stderr: "fatal: Needed a single revision",
      },
    });
    await expect(list(runner, "")).rejects.toThrow(HostUpdateReadError);
    expect(runner.run).not.toHaveBeenCalledWith(
      "git",
      expect.arrayContaining(["rev-list"]),
      expect.anything(),
    );
  });
});

describe("readChanges", () => {
  const diff = ["diff-tree", "-r", "-z", "--no-commit-id"];

  it("diffs a commit against its first parent only, a merge commit included", async () => {
    const runner = runnerWith({});
    await changes(runner, ["s", "side"]);
    called(runner, [...diff, "--ignore-submodules=none", "s", "a"]);
  });

  it("diffs a root commit against the empty tree", async () => {
    const runner = runnerWith({});
    await changes(runner, []);
    called(runner, [...diff, "--ignore-submodules=none", "--root", "a"]);
  });

  it("reads a path with non-ASCII and special characters exactly, so no quoting hides a host input", async () => {
    const odd = 'infra/hosts/vps/roles/k3s/files/né "x"\ny';
    const runner = runnerWith({ "diff-tree": { stdout: raw([odd, TASK]) } });
    await expect(changes(runner)).resolves.toEqual({
      paths: [odd, TASK],
      links: [],
    });
  });

  it("names the symlinks and submodules a commit writes, since the diff does not show their content", async () => {
    const stdout = `${raw(["plain"])}${raw(["link"], "120000")}${raw(["module"], "160000")}`;
    const runner = runnerWith({ "diff-tree": { stdout } });
    await expect(changes(runner)).resolves.toMatchObject({
      links: ["link", "module"],
    });
  });

  it.each([
    ["deletes a symlink", ":120000 000000 111 000 D\0gone\0"],
    ["turns a symlink into a file", ":120000 100644 111 222 T\0gone\0"],
    ["deletes a submodule", ":160000 000000 111 000 D\0gone\0"],
  ])("names a link when a commit %s", async (_case, stdout) => {
    const runner = runnerWith({ "diff-tree": { stdout } });
    await expect(changes(runner)).resolves.toMatchObject({ links: ["gone"] });
  });

  it.each([
    ["is cut off inside a path", `:000000 100644 000 111 A\0${TASK}`],
    ["lacks a path", ":000000 100644 000 111 A\0"],
    ["is not in the raw format", `${TASK}\0x\0`],
  ])("refuses a diff that %s", async (_case, stdout) => {
    const runner = runnerWith({ "diff-tree": { stdout } });
    await expect(changes(runner)).rejects.toThrow(
      /unreadable list of changed paths for commit a.*rerun/,
    );
  });
});

describe("a failed git call", () => {
  const fix =
    "fatal: bad. Fetch origin, check the --since and --main refs, then rerun.";

  it.each([
    [
      "rev-parse --verify --end-of-options applied",
      "could not read commit applied",
    ],
    ["rev-list", "could not read the commits of origin/main since applied"],
    ["rev-parse --is-shallow", "could not tell whether the clone is complete"],
  ])("says how to fix a failed %s", async (call, failure) => {
    const runner = runnerWith({});
    const answer = runner.run.getMockImplementation();
    runner.run.mockImplementation(async (command, args) =>
      args.join(" ").startsWith(call)
        ? { stdout: "", stderr: "fatal: bad", code: 128 }
        : await answer!(command, args),
    );
    await expect(list(runner, "applied")).rejects.toThrow(`${failure}: ${fix}`);
  });

  it("says how to fix a failed diff-tree", async () => {
    const runner = runnerWith({
      "diff-tree": { code: 128, stderr: "fatal: bad" },
    });
    await expect(changes(runner)).rejects.toThrow(
      `could not read the changed paths of commit a: ${fix}`,
    );
  });
});
