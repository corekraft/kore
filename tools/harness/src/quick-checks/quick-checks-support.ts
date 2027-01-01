import { vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";

export const VALID_BODY = "Summary.\n\nSafety pattern: no-behaviour-change\n";

export const WORKTREES = {
  code: 0,
  stdout:
    "worktree /repo\nHEAD 1111\nbranch refs/heads/main\n\nworktree /wt/other\nHEAD 2222\nbranch refs/heads/other-branch\n",
  stderr: "",
};

export type Result = { code: number; stdout: string; stderr: string };

export function contextWith(
  changed: string[],
  results: Record<string, Result>,
  deleted: string[] = [],
  options: Record<string, string | boolean> = {},
) {
  const run = vi.fn(
    async (command: string, args: string[]): Promise<Result> => {
      const key = [command, ...args].join(" ");
      if (
        /^git diff --name-only --diff-filter=d origin\/.+\.\.\.HEAD$/.test(key)
      ) {
        return { code: 0, stdout: changed.join("\n"), stderr: "" };
      }
      if (
        /^git diff --no-renames --name-only origin\/.+\.\.\.HEAD$/.test(key)
      ) {
        return {
          code: 0,
          stdout: [...changed, ...deleted].join("\n"),
          stderr: "",
        };
      }
      return results[key] ?? { code: 0, stdout: "", stderr: "" };
    },
  );
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    options,
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn(), exists: vi.fn() },
      cwd: "/repo",
      stdout: vi.fn(),
      stderr,
      env: {},
    },
  } as unknown as CommandContext;
  return { context, run, stderr };
}
