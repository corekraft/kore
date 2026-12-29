import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CommandContext } from "../../src/runtime/index.js";
import { runQuickChecks } from "../../src/quick-checks/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const SCRATCH = resolve(here, "../../../../.kore/tmp");

interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

function git(cwd: string, args: string[]): Result {
  const done = spawnSync(
    "git",
    [
      "-c",
      "user.name=quick-checks",
      "-c",
      "user.email=quick-checks@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8", env: { PATH: process.env["PATH"] ?? "" } },
  );
  return { code: done.status ?? 1, stdout: done.stdout, stderr: done.stderr };
}

function commit(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  git(root, ["add", path]);
  git(root, ["commit", "-q", "-m", `change ${path}`]);
}

function contextAt(root: string): {
  context: CommandContext;
  warnings: string[];
} {
  const warnings: string[] = [];
  const runner = {
    run: async (command: string, args: string[]): Promise<Result> =>
      command === "git" ? git(root, args) : { code: 0, stdout: "", stderr: "" },
  };
  const deps = {
    runner,
    root: () => Promise.resolve(root),
    stderr: (text: string) => {
      warnings.push(text);
    },
    fs: { readFile: () => Promise.reject(new Error("unused")) },
    env: {},
  };
  return {
    context: { options: {}, deps } as unknown as CommandContext,
    warnings,
  };
}

let root = "";

beforeEach(() => {
  mkdirSync(SCRATCH, { recursive: true });
  root = mkdtempSync(join(SCRATCH, "quick-checks-git-"));
  git(root, ["init", "-q", "-b", "main"]);
  commit(root, "notes/a.txt", "one\n");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("quick checks on a real git repository: the branch check against origin/main", () => {
  it("refuses a branch that conflicts with origin/main, and names the conflicted file", async () => {
    git(root, ["checkout", "-q", "-b", "feature"]);
    commit(root, "notes/a.txt", "feature\n");
    git(root, ["checkout", "-q", "main"]);
    commit(root, "notes/a.txt", "main\n");
    git(root, ["update-ref", "refs/remotes/origin/main", "main"]);
    git(root, ["checkout", "-q", "feature"]);
    const { context, warnings } = contextAt(root);
    await expect(runQuickChecks(context, undefined)).rejects.toThrow(
      "conflicts with origin/main in notes/a.txt",
    );
    expect(warnings.join("")).toContain("could not fetch origin/main");
  });

  it("passes a branch that is only behind origin/main, since the merge has no conflict", async () => {
    git(root, ["checkout", "-q", "-b", "feature"]);
    commit(root, "notes/c.txt", "feature\n");
    git(root, ["checkout", "-q", "main"]);
    commit(root, "notes/b.txt", "main\n");
    git(root, ["update-ref", "refs/remotes/origin/main", "main"]);
    git(root, ["checkout", "-q", "feature"]);
    const { context } = contextAt(root);
    await expect(runQuickChecks(context, undefined)).resolves.toBeUndefined();
  });
});
