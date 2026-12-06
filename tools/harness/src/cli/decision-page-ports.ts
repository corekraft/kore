import {
  ONE_WAY_WAIT_LABEL,
  PAGES_BRANCH,
  PageError,
  type OwnerItem,
  type PagePorts,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";

type Gh = (args: readonly string[], what: string) => Promise<string>;

function parse<T>(text: string, what: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new PageError(
      `gh printed ${what} that is not JSON. Rerun the same command; nothing was written.`,
    );
  }
}

function ghCall(runner: Runner, root: string): Gh {
  return async (args, what) => {
    const done = await runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new PageError(
        `gh ${what} failed: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`,
      );
    }
    return done.stdout;
  };
}

function withoutGitEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

function gitCall(
  runner: Runner,
  root: string,
  env: Readonly<Record<string, string | undefined>>,
): PagePorts["git"] {
  return async (args, input) => {
    const done = await runner.run("git", args, {
      cwd: root,
      env: withoutGitEnv(env),
      ...(input === undefined ? {} : { input }),
    });
    if (done.code !== 0) {
      throw new PageError(
        `git ${args[0]} failed: ${done.stderr.trim()}. Check that origin is reachable and that ${PAGES_BRANCH} exists, then rerun the same command: a refused push writes nothing.`,
      );
    }
    return done.stdout;
  };
}

function ownerItemsOf(gh: Gh): PagePorts["ownerItems"] {
  return async (repo) => {
    const found = new Map<number, OwnerItem>();
    for (const label of [ONE_WAY_WAIT_LABEL, "ready-for-human"]) {
      const listed = await gh(
        [
          "issue",
          "list",
          "--repo",
          repo,
          "--state",
          "open",
          "--label",
          label,
          "--limit",
          "500",
          "--json",
          "number,title",
        ],
        `issue list for ${label}`,
      );
      for (const item of parse<OwnerItem[]>(listed, "the issue list")) {
        found.set(item.number, item);
      }
    }
    return [...found.values()];
  };
}

function commentsOf(gh: Gh): PagePorts["comments"] {
  return async (number, repo) => {
    const viewed = await gh(
      ["issue", "view", number, "--repo", repo, "--json", "comments"],
      "issue view",
    );
    const { comments } = parse<{ comments: { body: string }[] }>(
      viewed,
      "the issue's comments",
    );
    return comments.map((comment) => comment.body);
  };
}

function commentOf(gh: Gh): PagePorts["comment"] {
  return async (number, repo, body) => {
    const posted = await gh(
      ["issue", "comment", number, "--repo", repo, "--body", body],
      "issue comment",
    );
    return posted.trim();
  };
}

export function pagePorts(context: CommandContext, root: string): PagePorts {
  const { runner, env } = context.deps;
  const gh = ghCall(runner, root);
  return {
    env,
    git: gitCall(runner, root, env),
    issue: (number) => numberedIssue(runner, root, number),
    ownerItems: ownerItemsOf(gh),
    comments: commentsOf(gh),
    comment: commentOf(gh),
  };
}
