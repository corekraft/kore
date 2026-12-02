import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { TestContext } from "vitest";
import { cleanGitEnv } from "../../src/testing/index.js";

const script = fileURLToPath(
  new URL("../../src/cli/identity-check-main.mjs", import.meta.url),
);

type Files = Readonly<Record<string, string>>;

export function compare(
  t: TestContext,
  before: Files,
  after: Files,
  paths: string[] = [],
) {
  const scratch = join(process.cwd(), ".kore");
  mkdirSync(scratch, { recursive: true });
  const cwd = mkdtempSync(join(scratch, "identity-check-test-"));
  t.onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      env: cleanGitEnv(),
      encoding: "utf8",
    }).trim();
  const commit = (files: Files, message: string) => {
    for (const [path, text] of Object.entries(files)) {
      const target = join(cwd, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text);
    }
    git("add", "--all");
    git(
      "-c",
      "user.name=Identity Test",
      "-c",
      "user.email=identity@example.invalid",
      "-c",
      "commit.gpgSign=false",
      "-c",
      "core.hooksPath=.git/no-hooks",
      "commit",
      "-qm",
      message,
    );
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  const base = commit(before, "base");
  const head = commit(after, "head");
  for (const path of Object.keys(after)) {
    rmSync(join(cwd, path), { force: true });
  }
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [script, base, head, "--json", "--", ...paths],
    {
      cwd,
      env: { ...cleanGitEnv(), TMPDIR: cwd },
      encoding: "utf8",
    },
  );
  return { status, stdout, stderr };
}
