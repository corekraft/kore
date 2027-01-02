import { execFileSync } from "node:child_process";
import type { BaselineReader } from "./baseline.js";

export interface GitBaselineOptions {
  cwd: string;
  base: string;
  head: string;
}

const UNKNOWN_REF =
  /unknown revision|ambiguous argument|not a valid object name|bad revision/;

function stderrOf(error: unknown): string {
  const stderr = (error as { stderr?: unknown }).stderr;
  return stderr === undefined ? String(error) : String(stderr).trim();
}

export function gitBaselineReader(options: GitBaselineOptions): BaselineReader {
  const git = (args: string[]): string => {
    try {
      return execFileSync("git", args, {
        cwd: options.cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      if (!UNKNOWN_REF.test(stderrOf(error))) {
        throw error;
      }
      throw new Error(
        `git ${args.join(" ")} failed in ${options.cwd}: ${stderrOf(error)}. Fetch ${options.base} in that checkout, then rerun the check.`,
      );
    }
  };
  const readAt = (ref: string, path: string): string | undefined => {
    const listed = git([
      "ls-tree",
      "--full-tree",
      "--name-only",
      ref,
      "--",
      path,
    ]);
    return listed.trim() === "" ? undefined : git(["show", `${ref}:${path}`]);
  };
  return {
    changedPaths: () =>
      git(["diff", "--name-only", `${options.base}...${options.head}`])
        .split("\n")
        .filter((path) => path !== ""),
    readMain: (path) => readAt(options.base, path),
    readHead: (path) => readAt(options.head, path),
  };
}
