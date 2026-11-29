import { describe, expect, it } from "vitest";
import type { RunResult, Runner } from "../src/runtime/index.js";
import {
  readRepositoryTree,
  repositoryRoot,
  trackedPaths,
  type TreeIO,
} from "../scripts/convert-adr-headers.js";

// ADR: 0193 (the code header form, from its 2026-11-28 Refinements)

// The script reaches git only through the harness runner (AGENTS.md: side effects
// behind an interface), so these cases drive it with a fake runner and fake files.

interface Call {
  command: string;
  args: string[];
  cwd: string | undefined;
}

function fakeRunner(reply: (args: readonly string[]) => RunResult): {
  runner: Runner;
  calls: Call[];
} {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      calls.push({ command, args: [...args], cwd: options?.cwd });
      return reply(args);
    },
  };
  return { runner, calls };
}

const ok = (stdout: string): RunResult => ({ stdout, stderr: "", code: 0 });

describe("repositoryRoot: the root comes from the runner's git", () => {
  it("asks git for the top of the worktree and returns it without its newline", async () => {
    const { runner, calls } = fakeRunner(() => ok("/work/kore\n"));
    expect(await repositoryRoot(runner)).toBe("/work/kore");
    expect(calls).toEqual([
      {
        command: "git",
        args: ["rev-parse", "--show-toplevel"],
        cwd: undefined,
      },
    ]);
  });

  it("refuses with git's own message when the directory is not a repository", async () => {
    const { runner } = fakeRunner(() => ({
      stdout: "",
      stderr: "fatal: not a git repository\n",
      code: 128,
    }));
    await expect(repositoryRoot(runner)).rejects.toThrow(
      "git rev-parse --show-toplevel exited 128: fatal: not a git repository. Run this script from the repository root of a kore checkout, with git on PATH.",
    );
  });
});

describe("trackedPaths: the listing comes from the runner's git, in the root", () => {
  it("refuses with git's message and the fix when the listing fails", async () => {
    const { runner } = fakeRunner(() => ({
      stdout: "",
      stderr: "git: command not found\n",
      code: 127,
    }));
    await expect(trackedPaths(runner, "/work/kore")).rejects.toThrow(
      "git ls-files -z exited 127: git: command not found. Run this script from the repository root of a kore checkout, with git on PATH.",
    );
  });

  it("splits git's NUL-separated list and runs it in the repository root", async () => {
    const { runner, calls } = fakeRunner(() => ok("a.ts\0sub/b.md\0"));
    expect(await trackedPaths(runner, "/work/kore")).toEqual([
      "a.ts",
      "sub/b.md",
    ]);
    expect(calls).toEqual([
      { command: "git", args: ["ls-files", "-z"], cwd: "/work/kore" },
    ]);
  });
});

describe("readRepositoryTree: only text code files that are regular files", () => {
  const files: Record<string, Uint8Array> = {
    "a.ts": new TextEncoder().encode("// Docs: x\n"),
    "bin.ts": new Uint8Array([1, 0, 2]),
    "link.ts": new TextEncoder().encode("linked\n"),
    "notes.md": new TextEncoder().encode("# notes\n"),
  };
  const io: TreeIO = {
    isFile: (path) => path in files && path !== "link.ts",
    read: (path) => files[path] ?? new Uint8Array(),
  };

  it("returns the text files, skipping markdown, symlinks, missing files and binary files", async () => {
    const { runner, calls } = fakeRunner(() =>
      ok("a.ts\0bin.ts\0link.ts\0notes.md\0gone.ts\0"),
    );
    expect(await readRepositoryTree(runner, "/work/kore", io)).toEqual([
      { path: "a.ts", text: "// Docs: x\n" },
    ]);
    expect(calls).toEqual([
      { command: "git", args: ["ls-files", "-z"], cwd: "/work/kore" },
    ]);
  });
});
