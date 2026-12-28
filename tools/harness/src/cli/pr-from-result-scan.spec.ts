import { describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { recordOf } from "./pr-from-result-kore.js";
import {
  SCANNER_ARGS,
  scanOrDiscard,
  type Worktree,
} from "./pr-from-result-scan.js";

const ROOT = "/repo";
const BRANCH = "ticket-9304-result";
const WORKTREE = `${ROOT}/.claude/worktrees/${BRANCH}`;
const TARGET: Worktree = {
  root: ROOT,
  branch: BRANCH,
  worktree: WORKTREE,
  paths: ["docs/note.md"],
};

const clean: RunResult = { code: 0, stdout: "", stderr: "" };

const runnerReplying = (...replies: RunResult[]) => {
  const run = vi.fn(async (command: string) =>
    command === "git" ? clean : (replies.shift() ?? clean),
  );
  const runner: Runner = { run };
  return { runner, run };
};

const filesystem = (present = true, content = "") => {
  const exists = vi.fn(async () => present);
  const remove = vi.fn(async () => undefined);
  const readFile = vi.fn(async () => content);
  const fs = { exists, remove, readFile } as unknown as FileSystem;
  return { fs, exists, remove, readFile };
};

describe("the secret scan of the diff", () => {
  it("passes a diff that the scanner finds nothing in, scanning the written file in the worktree", async () => {
    const { runner, run } = runnerReplying(clean);
    const { fs } = filesystem();

    await expect(scanOrDiscard(runner, fs, TARGET)).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledWith(
      "trufflehog",
      [...SCANNER_ARGS, `${WORKTREE}/docs/note.md`],
      { cwd: ROOT },
    );
  });

  it("scans nothing and passes when the diff has no written file", async () => {
    const { runner, run } = runnerReplying(clean);
    const { fs } = filesystem();

    await scanOrDiscard(runner, fs, { ...TARGET, paths: [] });
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a diff that the scanner finds a secret in, in one sentence", async () => {
    const { runner } = runnerReplying({
      code: 0,
      stdout: '{"a":1}\n',
      stderr: "",
    });
    const { fs } = filesystem();

    await expect(scanOrDiscard(runner, fs, TARGET)).rejects.toThrow(
      "The secret scan of the diff found a secret, so nothing was committed and no branch was made.",
    );
  });

  it("counts each secret that the scanner names", async () => {
    const { runner } = runnerReplying({
      code: 0,
      stdout: '{"a":1}\n{"a":2}\n',
      stderr: "",
    });
    const { fs } = filesystem();

    await expect(scanOrDiscard(runner, fs, TARGET)).rejects.toThrow(
      "The secret scan of the diff found 2 secrets, so nothing was committed and no branch was made.",
    );
  });

  it("refuses when the scanner exits with an error, and names the way to get it, in one sentence", async () => {
    const { runner } = runnerReplying({ code: 2, stdout: "", stderr: "boom" });
    const { fs } = filesystem();

    await expect(scanOrDiscard(runner, fs, TARGET)).rejects.toThrow(
      "The secret scan did not run with exit code 2, so nothing was committed; run mise install to get the pinned trufflehog, then rerun.",
    );
  });

  it("refuses when the scanner cannot start, and does not pass a missing scan as clean", async () => {
    const runner: Runner = {
      run: vi.fn(async (command: string) => {
        if (command === "trufflehog") {
          throw new Error("spawn trufflehog ENOENT");
        }
        return clean;
      }),
    };
    const { fs } = filesystem();

    await expect(scanOrDiscard(runner, fs, TARGET)).rejects.toThrow(
      "The secret scan did not run, so nothing was committed; run mise install to get the pinned trufflehog, then rerun.",
    );
  });
});

describe("the ignore mark of a written file, before the scan", () => {
  it("refuses a written file that holds an ignore mark before the scan runs, in one sentence", async () => {
    const { runner, run } = runnerReplying(clean);
    const { fs } = filesystem(true, "note trufflehog:ignore\n");

    await expect(scanOrDiscard(runner, fs, TARGET)).rejects.toThrow(
      /^Written file number 1 of the result holds an ignore mark, and the scan reads every line of each written file, so nothing was committed; .*\.$/u,
    );
    expect(run).not.toHaveBeenCalledWith(
      "trufflehog",
      expect.anything(),
      expect.anything(),
    );
  });
});

describe("the worktree of a diff that the scan refuses", () => {
  it("removes the worktree and the record of the unpack, then refuses", async () => {
    const { runner, run } = runnerReplying({
      code: 0,
      stdout: '{"a":1}\n',
      stderr: "",
    });
    const { fs, remove } = filesystem();

    await expect(scanOrDiscard(runner, fs, TARGET)).rejects.toThrow(
      "found a secret",
    );
    const gitCalls = run.mock.calls.filter(([command]) => command === "git");
    expect(gitCalls).toEqual([
      [
        "git",
        ["worktree", "remove", "--force", WORKTREE],
        {
          cwd: ROOT,
        },
      ],
    ]);
    expect(remove).toHaveBeenCalledWith(recordOf(ROOT, BRANCH));
  });

  it("says the worktree holds the secret when git cannot remove it, and names the command", async () => {
    const run = vi.fn(async (command: string) => {
      if (command === "git") {
        return { code: 1, stdout: "", stderr: "locked" };
      }
      return { code: 0, stdout: '{"a":1}\n', stderr: "" };
    });
    const { fs } = filesystem();

    await expect(scanOrDiscard({ run }, fs, TARGET)).rejects.toThrow(
      `The worktree ${WORKTREE} holds a secret and could not be removed, so remove it with git worktree remove --force ${WORKTREE} before anything else.`,
    );
  });

  it("says the worktree was not scanned when git cannot remove it after the scan did not run", async () => {
    const run = vi.fn(async (command: string) => {
      if (command === "git") {
        return { code: 1, stdout: "", stderr: "locked" };
      }
      throw new Error("spawn trufflehog ENOENT");
    });
    const { fs } = filesystem();

    await expect(scanOrDiscard({ run }, fs, TARGET)).rejects.toThrow(
      `The worktree ${WORKTREE} was not scanned and could not be removed, so remove it with git worktree remove --force ${WORKTREE} before anything else.`,
    );
  });
});
