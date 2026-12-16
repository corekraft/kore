import { execFileSync } from "node:child_process";

export interface GitLog {
  newestChangeDate(path: string, text: string): string | null;
}

export function sinceDate(
  flag: string,
  env: string,
  git: GitLog,
): string | null {
  return git.newestChangeDate(
    `infra/environments/${env}/environment.yaml`,
    `"${flag}": true`,
  );
}

export function gitLogAt(root: string): GitLog {
  return {
    newestChangeDate(path, text) {
      let out: string;
      try {
        out = execFileSync(
          "git",
          ["-C", root, "log", "-1", "--format=%cI", `-S${text}`, "--", path],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        );
      } catch {
        throw new Error(
          `No git history at ${root}. Run \`git -C ${root} status\` to see why, then point the reader at a repository.`,
        );
      }
      const date = out.trim();
      return date === "" ? null : date;
    },
  };
}
