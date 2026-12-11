import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeWriters, type ChangeCommit } from "../src/judge/index.js";
import { cleanGitEnv } from "../src/testing/index.js";

const HOOK = fileURLToPath(
  new URL("../../kore/.husky/prepare-commit-msg", import.meta.url),
);
const HAIKU = "claude-haiku-5-5";
const HAIKU_TRAILER =
  "Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>";

let dir = "";

function git(args: readonly string[], model?: string): string {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    env: cleanGitEnv({ ...process.env, KORE_MODEL: model }),
  });
}

function commitFile(name: string, message: string, model?: string): string {
  writeFileSync(join(dir, name), `${name}\n`);
  git(["add", name]);
  git(["commit", "-q", "-m", message], model);
  return headSha();
}

function headSha(): string {
  return git(["rev-parse", "HEAD"]).trim();
}

function messageOf(sha = "HEAD"): string {
  return git(["log", "-1", "--format=%B", sha]).trim();
}

function commitOf(sha: string): ChangeCommit {
  return { sha, parents: 1, message: messageOf(sha) };
}

function writersOf(sha: string) {
  return changeWriters([], [commitOf(sha)]);
}

function branchWithFeatureAndMain(): void {
  git(["checkout", "-q", "-b", "feat"]);
  commitFile("feat.txt", "Feat work");
  git(["checkout", "-q", "main"]);
  commitFile("main.txt", "Main work");
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "commit-trailer-hook-"));
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.name", "Hook Test"]);
  git(["config", "user.email", "hook@example.invalid"]);
  git(["config", "commit.gpgsign", "false"]);
  git(["config", "core.editor", "true"]);
  const hooks = join(dir, "hooks");
  mkdirSync(hooks);
  writeFileSync(
    join(hooks, "prepare-commit-msg"),
    `#!/usr/bin/env sh\nexec sh -e "${HOOK}" "$@"\n`,
    { mode: 0o755 },
  );
  git(["config", "core.hooksPath", hooks]);
  commitFile("start.txt", "Start");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the commit hook adds the trailer that names KORE_MODEL to a new commit", () => {
  it("adds a Co-Authored-By trailer that names KORE_MODEL", () => {
    expect(
      messageOf(commitFile("probe.txt", "Fix the probe", HAIKU)),
    ).toContain(HAIKU_TRAILER);
  });

  it.each(["claude-sonnet-5-5", "claude-opus-5-1", "claude-haiku-5"])(
    "the judge reads %s back as the same model id",
    (model) => {
      expect(
        writersOf(commitFile("probe.txt", "Fix the probe", model)),
      ).toEqual({ models: [model] });
    },
  );

  it("keeps the Claude trailer a message already names and adds no second one", () => {
    const sha = commitFile(
      "probe.txt",
      "Fix the probe\n\nCo-Authored-By: Claude Opus 5.1 <noreply@anthropic.com>",
      HAIKU,
    );
    expect(messageOf(sha).match(/co-authored-by/gi)).toHaveLength(1);
    expect(writersOf(sha)).toEqual({ models: ["claude-opus-5-1"] });
  });

  it("adds no trailer, and the judge counts no writer, when KORE_MODEL is not set", () => {
    const sha = commitFile("probe.txt", "Fix the probe");
    expect(messageOf(sha)).not.toContain("Co-Authored-By");
    expect(writersOf(sha)).toEqual({
      unknown: expect.stringContaining(sha.slice(0, 8)) as unknown,
    });
  });

  it.each([
    "Claude Haiku 5.5",
    "gpt-5-1",
    "claude-haiku-5-5[1m]",
    "claude-haiku-5-5-20251001",
  ])("adds no trailer when KORE_MODEL is %s", (model) => {
    const sha = commitFile("probe.txt", "Fix the probe", model);
    expect(messageOf(sha)).not.toContain("Co-Authored-By");
  });
});

describe("the commit hook leaves a commit alone when git does not write a new message", () => {
  it("adds no trailer to an amend that reuses the message", () => {
    commitFile("first.txt", "Fix the probe");
    git(["commit", "-q", "--amend", "--no-edit"], HAIKU);
    expect(messageOf()).not.toContain("Co-Authored-By");
  });

  it("adds no trailer to a commit that reuses another commit's message with -C", () => {
    commitFile("first.txt", "Fix the probe");
    writeFileSync(join(dir, "second.txt"), "second\n");
    git(["add", "second.txt"]);
    git(["commit", "-q", "-C", "HEAD"], HAIKU);
    expect(messageOf()).toBe("Fix the probe");
  });

  it("adds no trailer to a merge commit", () => {
    branchWithFeatureAndMain();
    git(["merge", "-q", "--no-ff", "-m", "Merge feat", "feat"], HAIKU);
    expect(messageOf()).not.toContain("Co-Authored-By");
  });

  it("adds no trailer to a squash commit", () => {
    branchWithFeatureAndMain();
    git(["merge", "-q", "--squash", "feat"]);
    git(["commit", "-q"], HAIKU);
    expect(messageOf()).not.toContain("Co-Authored-By");
  });

  it("adds no trailer to a commit with -m that follows a squash merge", () => {
    branchWithFeatureAndMain();
    git(["merge", "-q", "--squash", "feat"]);
    git(["commit", "-q", "-m", "Squashed feat"], HAIKU);
    expect(messageOf()).toBe("Squashed feat");
  });

  it("adds no trailer to a commit with -m that concludes a conflicted merge", () => {
    writeFileSync(join(dir, "a.txt"), "base\n");
    git(["add", "a.txt"]);
    git(["commit", "-q", "-m", "Base"]);
    git(["checkout", "-q", "-b", "feat"]);
    writeFileSync(join(dir, "a.txt"), "feat\n");
    git(["commit", "-q", "-am", "Feat change"]);
    git(["checkout", "-q", "main"]);
    writeFileSync(join(dir, "a.txt"), "main\n");
    git(["commit", "-q", "-am", "Main change"]);
    expect(() => git(["merge", "-q", "feat"])).toThrow();
    writeFileSync(join(dir, "a.txt"), "resolved\n");
    git(["add", "a.txt"]);
    git(["commit", "-q", "-m", "Resolve the merge"], HAIKU);
    expect(messageOf()).toBe("Resolve the merge");
  });

  it("adds no trailer to a commit that a cherry-pick makes", () => {
    git(["checkout", "-q", "-b", "feat"]);
    const sha = commitFile("feat.txt", "Feat work");
    git(["checkout", "-q", "main"]);
    git(["cherry-pick", sha], HAIKU);
    expect(messageOf()).toBe("Feat work");
  });

  it("adds no trailer to a commit that a rebase replays", () => {
    git(["checkout", "-q", "-b", "topic"]);
    commitFile("topic.txt", "Topic work");
    git(["checkout", "-q", "main"]);
    commitFile("main.txt", "Main work");
    git(["checkout", "-q", "topic"]);
    git(["rebase", "-q", "main"], HAIKU);
    expect(messageOf()).toBe("Topic work");
  });
});

describe("the commit hook stops a commit whose repository git cannot read, and names git's error", () => {
  it("exits non-zero, with git's own error, when the hook runs outside a repository", () => {
    const outside = mkdtempSync(join(tmpdir(), "commit-trailer-outside-"));
    try {
      const message = join(outside, "COMMIT_EDITMSG");
      writeFileSync(message, "Fix the probe\n");
      const run = spawnSync("sh", ["-e", HOOK, message, "message"], {
        cwd: outside,
        encoding: "utf8",
        env: cleanGitEnv({ ...process.env, KORE_MODEL: HAIKU }),
      });
      expect(run.status).not.toBe(0);
      expect(run.stderr).toContain("not a git repository");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
