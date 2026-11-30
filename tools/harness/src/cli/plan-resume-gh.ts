// The gh ports of `plan resume`: the issue's comments and main's head are read with read-only gh calls, and the one Resume
// comment is posted or updated in place. Each call runs in the checkout and names the issue's repository, so no current
// repository is assumed. The plan's resume functions take these ports, so they never start a process themselves.

import { CommandError, type CliDeps } from "../runtime/index.js";
import type { ResumeComment, ResumePorts } from "../plan/index.js";
import { succeeded } from "./plan-ranking-ask.js";

/** One comment line from gh's JSON output, as its id and body; undefined when a field is missing. */
function parseComment(line: string): ResumeComment | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  if (!("id" in value) || !("body" in value)) {
    return undefined;
  }
  const { id, body } = value;
  return typeof id === "number" && typeof body === "string"
    ? { id, body }
    : undefined;
}

/** The issue's comments from gh's JSON lines, one per line; refused when a line is not a readable comment. */
function commentsOf(stdout: string, number: string): ResumeComment[] {
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const parsed = parseComment(line);
      if (parsed === undefined) {
        throw new CommandError(
          `gh returned a comment on #${number} that is not readable ("${line.slice(0, 80)}"); rerun the command.`,
        );
      }
      return parsed;
    });
}

/** The gh-backed ports on one issue, each call run in the checkout and naming the issue's repository. */
export function resumePortsOf(
  deps: Pick<CliDeps, "runner" | "env">,
  root: string,
  issue: { number: string; repo: string },
): ResumePorts {
  const { number, repo } = issue;
  const gh = (args: readonly string[], input?: string) =>
    deps.runner.run("gh", args, {
      cwd: root,
      ...(input === undefined ? {} : { input }),
    });
  return {
    env: deps.env,
    async comments() {
      const done = await gh([
        "api",
        `repos/${repo}/issues/${number}/comments`,
        "--paginate",
        "--jq",
        ".[] | tojson",
      ]);
      return commentsOf(
        succeeded(done, `gh api failed to read the comments on #${number}`),
        number,
      );
    },
    async main() {
      const done = await gh([
        "api",
        `repos/${repo}/commits/main`,
        "--jq",
        ".sha",
      ]);
      return succeeded(done, `gh api failed to read main's head`).trim();
    },
    async post(body) {
      const done = await gh(
        ["issue", "comment", number, "--repo", repo, "--body-file", "-"],
        body,
      );
      return succeeded(
        done,
        `gh issue comment failed for issue #${number}`,
      ).trim();
    },
    async update(id, body) {
      const done = await gh(
        [
          "api",
          "--method",
          "PATCH",
          `repos/${repo}/issues/comments/${id}`,
          "--input",
          "-",
          "--jq",
          ".html_url",
        ],
        JSON.stringify({ body }),
      );
      return succeeded(
        done,
        `gh api failed to update comment ${id} on #${number}`,
      ).trim();
    },
  };
}
