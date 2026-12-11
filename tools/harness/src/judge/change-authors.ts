import type { Runner } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export interface ChangeCommit {
  readonly sha: string;
  readonly parents: number;
  readonly message: string;
}

export type ChangeWriters =
  { readonly models: readonly string[] } | { readonly unknown: string };

const COMMIT_LIMIT = 250;
const CLAUDE_TRAILER = /^co-authored-by:\s*claude\b.*$/gim;
const MODEL_TRAILER =
  /^co-authored-by:\s*claude\s+([a-z]+)\s+(\d+(?:\.\d+)*)\s*</i;

function claudeTrailers(message: string): {
  models: string[];
  unreadable: number;
} {
  const models: string[] = [];
  let unreadable = 0;
  for (const line of message.match(CLAUDE_TRAILER) ?? []) {
    const named = MODEL_TRAILER.exec(line);
    if (named === null) {
      unreadable += 1;
    } else {
      const [, family = "", version = ""] = named;
      models.push(
        `claude-${family.toLowerCase()}-${version.replaceAll(".", "-")}`,
      );
    }
  }
  return { models, unreadable };
}

export function trailerModels(message: string): string[] {
  return claudeTrailers(message).models;
}

function unnamedCommit(commit: ChangeCommit, named: number): string {
  const sha = commit.sha.slice(0, 8);
  return named === 0
    ? `commit ${sha} names no known model in a Co-Authored-By trailer, so its writer cannot be counted; add the trailer that names the model that wrote it, then push.`
    : `commit ${sha} has a Co-Authored-By trailer for Claude that names no known model, so a writer could go uncounted; name the model in that trailer or remove it, then push.`;
}

export function changeWriters(
  authors: readonly { readonly model: string }[],
  commits: readonly ChangeCommit[],
): ChangeWriters {
  if (commits.length === 0) {
    return {
      unknown:
        "the pull request has no commits to read, so its writers cannot be counted; push a commit, then rerun.",
    };
  }
  if (commits.length >= COMMIT_LIMIT) {
    return {
      unknown: `the pull request has ${COMMIT_LIMIT} or more commits, and the commits API returns at most ${COMMIT_LIMIT}, so its writers cannot be counted; split the change into smaller pull requests.`,
    };
  }
  const models = new Set(authors.map((author) => author.model));
  for (const commit of commits) {
    const { models: named, unreadable } = claudeTrailers(commit.message);
    if (commit.parents < 2 && (named.length === 0 || unreadable > 0)) {
      return { unknown: unnamedCommit(commit, named.length) };
    }
    named.forEach((model) => models.add(model));
  }
  return { models: [...models] };
}

export async function readChangeCommits(
  runner: Runner,
  input: { root: string; repo: string; pr: number },
): Promise<ChangeCommit[]> {
  const done = await runner.run(
    "gh",
    [
      "api",
      `repos/${input.repo}/pulls/${input.pr}/commits`,
      "--paginate",
      "--jq",
      ".[] | {sha: .sha, parents: (.parents | length), message: .commit.message}",
    ],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh api failed for PR #${input.pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun.`,
    );
  }
  return done.stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as ChangeCommit);
}
