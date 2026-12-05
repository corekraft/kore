import {
  CommandError,
  type CliDeps,
  type CommandContext,
} from "../runtime/index.js";
import type { ResumeComment, ResumePorts } from "../plan/index.js";
import { authoredCommentsOf } from "./marker-author-reads.js";
import { succeeded } from "./plan-ranking-ask.js";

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

export function trustedResumePortsOf(
  context: CommandContext,
  root: string,
  issue: { number: string; repo: string },
): ResumePorts {
  const legacy = resumePortsOf(context.deps, root, issue);
  return {
    ...legacy,
    async comments() {
      const authored = await authoredCommentsOf(
        context,
        issue.repo,
        Number(issue.number),
      );
      if ("error" in authored) {
        throw new CommandError(authored.error);
      }
      return authored.value === undefined
        ? legacy.comments()
        : authored.value.map(({ id, body }) => ({ id, body }));
    },
  };
}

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
