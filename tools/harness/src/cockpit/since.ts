import { execFileSync, spawnSync } from "node:child_process";

export interface GitLog {
  newestChangeDate(path: string, text: string): string | null;
  presentAtHead(path: string, text: string): boolean;
}

export function sinceDate(
  flag: string,
  env: string,
  git: GitLog,
): string | null {
  const path = `infra/environments/${env}/environment.yaml`;
  const text = `"${flag}": true`;
  if (!git.presentAtHead(path, text)) {
    return null;
  }
  return git.newestChangeDate(path, text);
}

export function gitLogAt(root: string): GitLog {
  return {
    newestChangeDate(path, text) {
      const out = runGit(root, [
        "log",
        "-1",
        "--format=%cI",
        `-S${text}`,
        "--",
        path,
      ]);
      const date = out.trim();
      return date === "" ? null : date;
    },
    presentAtHead(path, text) {
      const result = spawnSync(
        "git",
        ["-C", root, "grep", "-q", "-F", "-e", text, "HEAD", "--", path],
        { stdio: ["ignore", "pipe", "pipe"] },
      );
      if (result.error !== undefined) {
        throw unreadable(root, result.error.message);
      }
      if (result.status === 0) {
        return true;
      }
      if (result.status === 1) {
        return false;
      }
      throw unreadable(root, String(result.stderr).trim());
    },
  };
}

function runGit(root: string, args: string[]): string {
  try {
    return execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const detail =
      error instanceof Error && "stderr" in error
        ? String(error.stderr).trim()
        : String(error);
    throw unreadable(root, detail);
  }
}

function unreadable(root: string, detail: string): Error {
  return new Error(
    `Cannot read the git history of ${root}: ${detail}. Run \`git -C ${root} status\` to see why, then point the reader at a repository.`,
  );
}
