import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { gitAppSource } from "./app-source.js";

const dir = "/work/leads";
const GIT = "git";

function answeringRunner(answers: Record<string, string | Error>) {
  const run = vi.fn<Runner["run"]>(async (_command, args) => {
    const answer = answers[args.slice(2).join(" ")];
    if (answer === undefined) {
      throw new Error(`unscripted git call: ${args.join(" ")}`);
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return { stdout: answer, stderr: "", code: 0 };
  });
  return { run } satisfies Runner;
}

const failedGit = (args: string[]) =>
  new CommandError(GIT, args, {
    stdout: "",
    stderr: "fatal: bad revision",
    code: 128,
  });

test("with the app folder '.', each read runs the same git command as the app at the repository root", async () => {
  const runner = answeringRunner({
    "ls-files -z": "VERSION\0",
    "diff --name-only -z main HEAD": "VERSION\0",
    "show HEAD:VERSION": "1.2.3\n",
    "show main:flags.yaml": "{}",
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    folder: ".",
    readText: async () => undefined,
  });
  expect(await source.trackedPaths()).toEqual(["VERSION"]);
  expect(await source.changedPaths()).toEqual(["VERSION"]);
  expect(await source.headText("VERSION")).toBe("1.2.3\n");
  expect(await source.baseFlagsText()).toBe("{}");
  expect(runner.run.mock.calls.map(([, args]) => args)).toEqual([
    ["-C", dir, "ls-files", "-z"],
    ["-C", dir, "diff", "--name-only", "-z", "main", "HEAD"],
    ["-C", dir, "show", "HEAD:VERSION"],
    ["-C", dir, "show", "main:flags.yaml"],
  ]);
});

test("with the app folder apps/undercurrent, headText reads apps/undercurrent/VERSION at HEAD and names that path when git cannot read it", async () => {
  const runner = answeringRunner({
    "show HEAD:apps/undercurrent/VERSION": "1.2.3\n",
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    folder: "apps/undercurrent",
    readText: async () => undefined,
  });
  expect(await source.headText("VERSION")).toBe("1.2.3\n");
  expect(runner.run).toHaveBeenCalledWith(GIT, [
    "-C",
    dir,
    "show",
    "HEAD:apps/undercurrent/VERSION",
  ]);

  const missing = gitAppSource({
    runner: answeringRunner({
      "show HEAD:apps/undercurrent/VERSION": failedGit(["show"]),
    }),
    dir,
    base: "main",
    folder: "apps/undercurrent",
    readText: async () => undefined,
  });
  await expect(missing.headText("VERSION")).rejects.toThrow(
    "eval could not read apps/undercurrent/VERSION at HEAD with git: fatal: bad revision",
  );
});

test("with the app folder apps/undercurrent, the tracked, changed and changed-with-status paths are the files under the folder, relative to it, and a file outside it is dropped", async () => {
  const runner = answeringRunner({
    "ls-files -z -- apps/undercurrent":
      "apps/undercurrent/VERSION\0apps/undercurrent/flags.yaml\0",
    "diff --name-only -z main HEAD -- apps/undercurrent":
      "apps/undercurrent/migrations/0002.sql\0apps/undercurrent/flags.yaml\0apps/other/src/x.ts\0",
    "diff --name-status -z --no-renames main HEAD -- apps/undercurrent":
      "A\0apps/undercurrent/migrations/0002.sql\0M\0apps/undercurrent/flags.yaml\0",
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    folder: "apps/undercurrent",
    readText: async () => undefined,
  });
  expect(await source.trackedPaths()).toEqual(["VERSION", "flags.yaml"]);
  expect(await source.changedPaths()).toEqual([
    "migrations/0002.sql",
    "flags.yaml",
  ]);
  expect(await source.changes()).toEqual([
    { status: "A", path: "migrations/0002.sql" },
    { status: "M", path: "flags.yaml" },
  ]);
});

test("with the app folder apps/undercurrent, the flags file is read from the folder in the working tree, at the base and at each commit", async () => {
  const readText = vi.fn(async () => "{}");
  const runner = answeringRunner({
    "show main:apps/undercurrent/flags.yaml": "base flags",
    "rev-list --reverse --first-parent main..HEAD -- apps/undercurrent":
      "aaa111\n",
    "log -1 --format=%B aaa111": "feat: add it\n",
    "diff --name-only -z aaa111^ aaa111 -- apps/undercurrent":
      "apps/undercurrent/flags.yaml\0",
    "diff --name-status -z --no-renames aaa111^ aaa111 -- apps/undercurrent":
      "M\0apps/undercurrent/flags.yaml\0",
    "show aaa111:apps/undercurrent/flags.yaml": "head flags",
    "show aaa111^:apps/undercurrent/flags.yaml": failedGit(["show"]),
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    folder: "apps/undercurrent",
    readText,
  });
  expect(await source.flagsText()).toBe("{}");
  expect(readText).toHaveBeenCalledWith(`${dir}/apps/undercurrent/flags.yaml`);
  expect(await source.baseFlagsText()).toBe("base flags");
  expect(await source.commits()).toEqual([
    {
      sha: "aaa111",
      message: "feat: add it\n",
      changedPaths: ["flags.yaml"],
      addedOrChangedPaths: ["flags.yaml"],
      flagsText: "head flags",
      parentFlagsText: undefined,
    },
  ]);
});
