import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { gitAppSource } from "./app-source.js";

const dir = "/work/leads";
const GIT = "git";

function scriptedRunner(...outcomes: (string | Error)[]) {
  const run = vi.fn<Runner["run"]>();
  for (const outcome of outcomes) {
    if (outcome instanceof Error) {
      run.mockRejectedValueOnce(outcome);
    } else {
      run.mockResolvedValueOnce({ stdout: outcome, stderr: "", code: 0 });
    }
  }
  return { run } satisfies Runner;
}

const failedGit = (args: string[]) =>
  new CommandError(GIT, args, {
    stdout: "",
    stderr: "fatal: bad revision",
    code: 128,
  });

test("the tracked paths are the files git tracks, read NUL-separated so a quoted name is never mistaken", async () => {
  const runner = scriptedRunner("deploy/app.yaml\0flags.yaml\0");
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.trackedPaths()).toEqual([
    "deploy/app.yaml",
    "flags.yaml",
  ]);
  expect(runner.run).toHaveBeenCalledWith(GIT, ["-C", dir, "ls-files", "-z"]);
});

test("the changed paths are the files git lists between the base and HEAD, read NUL-separated so a quoted name is never mistaken", async () => {
  const runner = scriptedRunner("src/app.ts\0flags.yaml\0");
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.changedPaths()).toEqual(["src/app.ts", "flags.yaml"]);
  expect(runner.run).toHaveBeenCalledWith(GIT, [
    "-C",
    dir,
    "diff",
    "--name-only",
    "-z",
    "main",
    "HEAD",
  ]);
});

test("the changes are each path with its git status, renames shown as a delete and an add", async () => {
  const runner = scriptedRunner(
    "A\0migrations/0002.sql\0M\0flags.yaml\0D\0migrations/0001.sql\0",
  );
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.changes()).toEqual([
    { status: "A", path: "migrations/0002.sql" },
    { status: "M", path: "flags.yaml" },
    { status: "D", path: "migrations/0001.sql" },
  ]);
  expect(runner.run).toHaveBeenCalledWith(GIT, [
    "-C",
    dir,
    "diff",
    "--name-status",
    "-z",
    "--no-renames",
    "main",
    "HEAD",
  ]);
});

test("a file's text at HEAD is read with git show, and a file git cannot read is refused, naming it", async () => {
  const runner = scriptedRunner("create table a (id int)\n");
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.headText("migrations/0002.sql")).toBe(
    "create table a (id int)\n",
  );
  expect(runner.run).toHaveBeenCalledWith(GIT, [
    "-C",
    dir,
    "show",
    "HEAD:migrations/0002.sql",
  ]);

  const missing = gitAppSource({
    runner: scriptedRunner(failedGit(["show"])),
    dir,
    base: "main",
    readText: async () => undefined,
  });
  await expect(missing.headText("migrations/9.sql")).rejects.toThrow(
    "eval could not read migrations/9.sql at HEAD with git: fatal: bad revision",
  );
});

test("the head message is the full message of the head commit, read with git log", async () => {
  const runner = scriptedRunner(
    "feat: add it\n\nSafety-pattern: feature-flagged\n",
  );
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.headMessage()).toBe(
    "feat: add it\n\nSafety-pattern: feature-flagged\n",
  );
  expect(runner.run).toHaveBeenCalledWith(GIT, [
    "-C",
    dir,
    "log",
    "-1",
    "--format=%B",
    "HEAD",
  ]);
});

test("the base flags file is read from the base commit, and a base without one reads as none", async () => {
  const runner = scriptedRunner(
    failedGit(["-C", dir, "show", "main:flags.yaml"]),
  );
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.baseFlagsText()).toBeUndefined();
  expect(runner.run).toHaveBeenCalledWith(GIT, [
    "-C",
    dir,
    "show",
    "main:flags.yaml",
  ]);
});

test("a base flags file that exists is returned as text", async () => {
  const runner = scriptedRunner('{"service":"leads","flags":[]}');
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.baseFlagsText()).toBe('{"service":"leads","flags":[]}');
});

test("a git failure other than a missing file is not swallowed", async () => {
  const runner = scriptedRunner(new Error("spawn git ENOENT"));
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  await expect(source.baseFlagsText()).rejects.toThrow("spawn git ENOENT");
});

test("the working tree's flags.yaml is read from the app directory", async () => {
  const readText = vi.fn(async () => "{}");
  const source = gitAppSource({
    runner: scriptedRunner(),
    dir,
    base: "main",
    readText,
  });
  expect(await source.flagsText()).toBe("{}");
  expect(readText).toHaveBeenCalledWith(`${dir}/flags.yaml`);
});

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

test("the commits are the first-parent commits after the base, oldest first, each read against its own parent", async () => {
  const runner = answeringRunner({
    "rev-list --reverse --first-parent main..HEAD": "aaa111\nbbb222\n",
    "log -1 --format=%B aaa111":
      "feat: one\n\nSafety-pattern: expand-contract\n",
    "diff --name-only -z aaa111^ aaa111": "migrations/V4.sql\0src/a.ts\0",
    "show aaa111:flags.yaml": "flags at one",
    "show aaa111^:flags.yaml": "flags at base",
    "log -1 --format=%B bbb222":
      "feat: two\n\nSafety-pattern: feature-flagged\n",
    "diff --name-only -z bbb222^ bbb222": "flags.yaml\0",
    "show bbb222:flags.yaml": "flags at two",
    "show bbb222^:flags.yaml": "flags at one",
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  expect(await source.commits()).toEqual([
    {
      sha: "aaa111",
      message: "feat: one\n\nSafety-pattern: expand-contract\n",
      changedPaths: ["migrations/V4.sql", "src/a.ts"],
      flagsText: "flags at one",
      parentFlagsText: "flags at base",
    },
    {
      sha: "bbb222",
      message: "feat: two\n\nSafety-pattern: feature-flagged\n",
      changedPaths: ["flags.yaml"],
      flagsText: "flags at two",
      parentFlagsText: "flags at one",
    },
  ]);
});

test("a commit whose tree has no flags.yaml reads as no flags text", async () => {
  const runner = answeringRunner({
    "rev-list --reverse --first-parent main..HEAD": "aaa111\n",
    "log -1 --format=%B aaa111": "feat: one\n",
    "diff --name-only -z aaa111^ aaa111": "src/a.ts\0",
    "show aaa111:flags.yaml": failedGit(["show"]),
    "show aaa111^:flags.yaml": failedGit(["show"]),
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    readText: async () => undefined,
  });
  const [only] = await source.commits();
  expect(only?.flagsText).toBeUndefined();
  expect(only?.parentFlagsText).toBeUndefined();
});

test("with an app folder, the changed paths of a commit are relative to the app folder, so the check sees tests/bff-build.test.mjs", async () => {
  const runner = answeringRunner({
    "rev-list --reverse --first-parent main..HEAD -- apps/undercurrent":
      "cc4ecb99e751ea665983b44a575dc64ee409974e\n",
    "log -1 --format=%B cc4ecb99e751ea665983b44a575dc64ee409974e":
      "build(undercurrent): move the page server\n\nSafety-pattern: no-behaviour-change\n",
    "diff --name-only -z cc4ecb99e751ea665983b44a575dc64ee409974e^ cc4ecb99e751ea665983b44a575dc64ee409974e -- apps/undercurrent":
      "apps/undercurrent/bff/build.gradle.kts\0apps/undercurrent/tests/bff-build.test.mjs\0",
    "show cc4ecb99e751ea665983b44a575dc64ee409974e:apps/undercurrent/flags.yaml":
      failedGit(["show"]),
    "show cc4ecb99e751ea665983b44a575dc64ee409974e^:apps/undercurrent/flags.yaml":
      failedGit(["show"]),
  });
  const source = gitAppSource({
    runner,
    dir,
    base: "main",
    folder: "apps/undercurrent",
    readText: async () => undefined,
  });
  const [commit] = await source.commits();
  expect(commit?.changedPaths).toEqual([
    "bff/build.gradle.kts",
    "tests/bff-build.test.mjs",
  ]);
});

test("a base that git cannot resolve fails the commit list with the base to check", async () => {
  const source = gitAppSource({
    runner: scriptedRunner(failedGit(["rev-list"])),
    dir,
    base: "nope",
    readText: async () => undefined,
  });
  await expect(source.commits()).rejects.toThrow(
    "check that --base nope names a commit in that repository",
  );
});
