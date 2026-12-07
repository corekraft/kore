import {
  PAGES_BRANCH,
  PageError,
  type OwnerItem,
  type PagePorts,
} from "../decision/index.js";
import { FINDINGS_EXIT, SCAN_ARGS, findingsOf } from "../evidence/index.js";
import { IdeaError, numberedIssue } from "../idea/index.js";
import {
  DEFAULT_REPOSITORY,
  type CommandContext,
  type Runner,
} from "../runtime/index.js";

type Gh = (
  args: readonly string[],
  what: string,
  check?: string,
) => Promise<string>;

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
  return async (args, what, check = "Check `gh auth status`") => {
    const done = await runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new PageError(
        `gh ${what} failed: ${done.stderr.trim()}. ${check}, then rerun the same command.`,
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

function openIssuesOf(gh: Gh): PagePorts["openIssues"] {
  return async (repo) => {
    const listed = await gh(
      [
        "issue",
        "list",
        "--repo",
        repo,
        "--state",
        "open",
        "--limit",
        "1000",
        "--json",
        "number,title",
      ],
      "issue list",
    );
    return parse<OwnerItem[]>(listed, "the issue list");
  };
}

function commentsOf(gh: Gh): PagePorts["comments"] {
  return async (number, repo) => {
    const viewed = await gh(
      ["issue", "view", number, "--repo", repo, "--json", "comments"],
      "issue view",
      `Check the issue number ${number} and \`gh auth status\``,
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

function issueOf(runner: Runner, root: string): PagePorts["issue"] {
  return async (number) => {
    try {
      return await numberedIssue(runner, root, number);
    } catch (error) {
      if (error instanceof IdeaError) {
        throw new PageError(
          `Cannot resolve the GitHub repository for issue #${number}. Check \`gh auth status\`, then rerun \`decision page publish\`.`,
          { cause: error },
        );
      }
      throw error;
    }
  };
}

function readIssueOf(runner: Runner, root: string): PagePorts["readIssue"] {
  return async (number) => {
    const done = await runner.run(
      "gh",
      [
        "issue",
        "view",
        number,
        "--repo",
        DEFAULT_REPOSITORY,
        "--json",
        "state,url",
      ],
      { cwd: root },
    );
    return done.code === 0
      ? parse<{ state: string; url: string }>(done.stdout, "the linked issue")
      : { error: done.stderr.trim() };
  };
}

function scanOf(runner: Runner, root: string): PagePorts["scan"] {
  return async (file, text) => {
    const done = await runner.run("trufflehog", [...SCAN_ARGS], {
      cwd: root,
      input: text,
    });
    if (done.code === FINDINGS_EXIT) {
      const rule = findingsOf(done.stdout)[0]?.detector ?? "not named";
      throw new PageError(
        `The secret scan flagged ${file} (rule ${rule}), so nothing was written. Remove the secret from the page file or the issue title, then rerun \`decision page publish\`.`,
      );
    }
    if (done.code !== 0) {
      throw new PageError(
        `The secret scan could not scan ${file} (exit ${done.code}), so nothing was written. Install the pinned scanner with \`mise install\`, then rerun \`decision page publish\`.`,
      );
    }
  };
}

export function pagePorts(context: CommandContext, root: string): PagePorts {
  const { runner, env } = context.deps;
  const gh = ghCall(runner, root);
  return {
    env,
    git: gitCall(runner, root, env),
    issue: issueOf(runner, root),
    readIssue: readIssueOf(runner, root),
    scan: scanOf(runner, root),
    openIssues: openIssuesOf(gh),
    comments: commentsOf(gh),
    comment: commentOf(gh),
  };
}
