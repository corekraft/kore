import { execFileSync } from "node:child_process";
import type { BaselineReader, ChangedFile } from "./baseline.js";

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

function changedFileOf(line: string): ChangedFile {
  const [status = "", first, second] = line.split("\t");
  if (first === undefined) {
    throw new Error(
      `git diff gave a line that the list check cannot read: \`${line}\`. Report it to the harness owner.`,
    );
  }
  if (status.startsWith("R") && second !== undefined) {
    return { headPath: second, mainPath: first };
  }
  if (status === "A") {
    return { headPath: first, mainPath: undefined };
  }
  if (status === "D") {
    return { headPath: undefined, mainPath: first };
  }
  return { headPath: first, mainPath: first };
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
        `git ${args.join(" ")} failed in ${options.cwd}: ${stderrOf(error)}. Make sure git can resolve ${options.base} and ${options.head} in that checkout, fetch the one it lacks, then rerun the check.`,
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
    changedFiles: () =>
      git(["diff", "--name-status", "-M", `${options.base}...${options.head}`])
        .split("\n")
        .filter((line) => line !== "")
        .map(changedFileOf),
    readMain: (path) => readAt(options.base, path),
    readHead: (path) => readAt(options.head, path),
  };
}
