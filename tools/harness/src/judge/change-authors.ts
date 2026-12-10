import type { Runner } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export interface ChangeCommit {
  readonly sha: string;
  readonly parents: number;
  readonly message: string;
}

export type ChangeWriters =
  { readonly models: readonly string[] } | { readonly unknown: string };

const TRAILER = /^co-authored-by:\s*claude\s+([a-z]+)\s+(\d+(?:\.\d+)*)\s*</gim;

export function trailerModels(message: string): string[] {
  return [...message.matchAll(TRAILER)].map(
    ([, family = "", version = ""]) =>
      `claude-${family.toLowerCase()}-${version.replaceAll(".", "-")}`,
  );
}

export function changeWriters(
  authors: readonly { readonly model: string }[],
  commits: readonly ChangeCommit[],
): ChangeWriters {
  const models = new Set(authors.map((author) => author.model));
  for (const commit of commits) {
    const named = trailerModels(commit.message);
    if (named.length === 0 && commit.parents < 2) {
      return { unknown: commit.sha.slice(0, 8) };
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
