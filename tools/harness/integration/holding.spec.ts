import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOLDING_REPOSITORY,
  Holding,
  HoldingBuild,
} from "../src/holding/index.js";
import { ProcessRunner, withoutGitEnv } from "../src/runtime/index.js";
import { cleanGitEnv } from "../src/testing/index.js";

const runner = new ProcessRunner();
let dir: string;
let root: string;
let base: string;

async function git(cwd: string, ...args: string[]): Promise<string> {
  const done = await runner.run("git", args, { cwd, env: cleanGitEnv() });
  expect(done).toMatchObject({ code: 0 });
  return done.stdout.trim();
}

async function commit(repo: string, files: Record<string, string>) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(repo, path)), { recursive: true });
    await writeFile(join(repo, path), content);
  }
  await git(repo, "add", "--all", "--force");
  await git(repo, "commit", "-qm", "c");
  return await git(repo, "rev-parse", "HEAD");
}

async function repository(path: string) {
  await git(dir, "init", "-q", "-b", "main", path);
  await git(path, "config", "user.name", "t");
  await git(path, "config", "user.email", "t@t.invalid");
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "harness-holding-"));
  const origin = join(dir, "origin");
  root = join(dir, "kore");
  await repository(origin);
  base = await commit(origin, {
    ".gitignore": "*.log\n",
    "kept.txt": "kept\n",
    "old.txt": "old\n",
  });
  await git(dir, "clone", "-q", origin, root);
  await git(root, "config", "user.name", "t");
  await git(root, "config", "user.email", "t@t.invalid");
  await commit(origin, { "newer.txt": "newer\n" });
  vi.stubEnv("GIT_CONFIG_COUNT", "1");
  vi.stubEnv("GIT_CONFIG_KEY_0", `url.${join(dir, "holding")}.insteadOf`);
  vi.stubEnv("GIT_CONFIG_VALUE_0", HOLDING_REPOSITORY);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

async function held(written: Record<string, string>, deleted: string[]) {
  const holding = join(dir, "holding");
  await repository(holding);
  await git(holding, "switch", "-qc", "ticket/7");
  const files = [
    ...Object.entries(written).map(([path, content]) => ({
      path,
      mode: "100644",
      sha256: createHash("sha256").update(content).digest("hex"),
    })),
    ...deleted.map((path) => ({ path, deleted: true })),
  ];
  return await commit(holding, {
    "manifest.json": JSON.stringify({ ticket: 7, base, files }),
    ...Object.fromEntries(
      Object.entries(written).map(([path, text]) => [`files/${path}`, text]),
    ),
  });
}

async function hooks(marker: string) {
  for (const name of ["post-checkout", "pre-merge-commit", "post-merge"]) {
    const hook = join(root, ".git", "hooks", name);
    await writeFile(hook, `#!/bin/sh\ntouch ${marker}\n`);
    await chmod(hook, 0o755);
  }
}

const built = () =>
  new HoldingBuild(
    runner,
    root,
    withoutGitEnv(process.env),
    join(dir, "index"),
  );

describe("a holding commit against real git", () => {
  it("adds exactly the files of the manifest to the base, ignored ones too, then merges main", async () => {
    const name = await held({ "debug.log": "log\n", "kept.txt": "changed\n" }, [
      "old.txt",
    ]);
    const marker = join(dir, "hook-ran");
    await hooks(marker);
    const checked = await new Holding(runner, root).check(name);
    const worktree = join(dir, "work");

    const done = await built().commit(checked, "Add a log", worktree);

    expect(done.mergeProblem).toBeUndefined();
    expect(await git(root, "rev-parse", `${done.commit}^`)).toBe(base);
    expect(
      await git(
        root,
        "diff",
        "--name-status",
        "--no-renames",
        base,
        done.commit,
      ),
    ).toBe("A\tdebug.log\nM\tkept.txt\nD\told.txt");
    expect(await git(worktree, "rev-parse", "HEAD^1")).toBe(done.commit);
    expect(await git(worktree, "show", "HEAD:newer.txt")).toBe("newer");
    expect((await runner.run("ls", [marker])).code).not.toBe(0);
  });

  it("gives the diff against the base and makes no commit and no branch", async () => {
    const name = await held({ "added.txt": "added\n" }, []);
    const checked = await new Holding(runner, root).check(name);
    const before = await git(root, "rev-list", "--all");

    const diff = await built().diff(checked);

    expect(diff).toContain("+added");
    expect(diff).not.toContain("newer");
    expect(await git(root, "rev-list", "--all")).toBe(before);
    expect(await git(root, "status", "--porcelain")).toBe("");
  });

  it("refuses a file that would replace a folder the manifest does not delete", async () => {
    const name = await held({ "kept.txt/inside": "x\n" }, []);
    const checked = await new Holding(runner, root).check(name);

    await expect(built().diff(checked)).rejects.toThrow(/update-index/);
  });
});

describe("a holding commit that is built a second time", () => {
  it("continues from the commit of a run that stopped before the worktree", async () => {
    const name = await held({ "added.txt": "added\n" }, []);
    const checked = await new Holding(runner, root).check(name);
    const worktree = join(dir, "work");
    const first = await built().commit(checked, "Add a file", worktree);
    await git(root, "worktree", "remove", worktree);

    const again = await built().commit(checked, "Add a file", worktree);

    expect(again).toEqual(first);
    expect(await git(worktree, "show", "HEAD:added.txt")).toBe("added");
    expect(await git(root, "show", "-s", "--format=%B", again.commit)).toBe(
      `chore: apply the sandbox result of Add a file\n\nRefs #7\n\nHolding commit: ${name}`,
    );
  });

  it.each([
    ["behind main", false],
    ["the tip of main", true],
  ])(
    "adds nothing when it is run again after main moved, with a base %s",
    async (_, atTip) => {
      const name = await held({ "added.txt": "added\n" }, []);
      if (atTip) {
        await git(join(dir, "origin"), "reset", "-q", "--hard", base);
      }
      const holding = new Holding(runner, root);
      const worktree = join(dir, "work");
      await built().commit(await holding.check(name), "Add a file", worktree);
      const first = await git(worktree, "rev-parse", "HEAD");
      await commit(join(dir, "origin"), { "latest.txt": "latest\n" });

      await built().commit(await holding.check(name), "Add a file", worktree);

      expect(await git(worktree, "rev-parse", "HEAD")).toBe(first);
    },
  );
});

describe("a holding commit that holds a secret", () => {
  it("is refused before anything is built, without showing the value", async () => {
    const token = ["sk", "ant", "oat01", "made-up-".repeat(8)].join("-");
    const name = await held({ "env.txt": `TOKEN=${token}\n` }, []);

    const refused = new Holding(runner, root).check(name);

    await expect(refused).rejects.toThrow(
      "`env.txt` holds a secret the scan flags (Claude credential)",
    );
    await expect(refused).rejects.not.toThrow(token);
    expect(await git(root, "branch", "--format=%(refname:short)")).toBe("main");
    expect(await git(root, "status", "--porcelain")).toBe("");
  });
});
