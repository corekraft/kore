import type { Runner } from "../runtime/index.js";
import {
  needsGitHubFacts,
  type CommitChange,
  type CommitFact,
} from "./accept-rule.js";
import { listCommits, readChanges, type ReadOptions } from "./git-history.js";
import {
  ghPathGetter,
  readCheckRuns,
  readPullRequests,
  readRepositoryName,
  type PathGetter,
} from "./github-facts.js";

export interface ReadPolicy {
  needs?: (change: CommitChange) => boolean;
  cap?: number | undefined;
  held?: (fact: CommitFact) => boolean;
}

function notReadReason(
  sha: string,
  heldBy: string | undefined,
  policy: ReadPolicy,
  reads: number,
): string | undefined {
  if (heldBy !== undefined) {
    return `the GitHub facts of commit ${sha} are not read in this run, because commit ${heldBy} before it is held. A later run reads them once commit ${heldBy} is accepted.`;
  }
  if (policy.cap !== undefined && reads >= policy.cap) {
    return `the GitHub facts of commit ${sha} are not read in this run, because this run reads at most ${policy.cap} commits from GitHub. A later run reads them.`;
  }
  return undefined;
}

export async function readCommitFacts(
  runner: Runner,
  root: string,
  options: ReadOptions,
  source?: { get: PathGetter; repo: string },
  policy: ReadPolicy = {},
): Promise<CommitFact[]> {
  const needs = policy.needs ?? needsGitHubFacts;
  const { get, repo } = source ?? {
    get: ghPathGetter(runner, root),
    repo: await readRepositoryName(runner, root),
  };
  const facts: CommitFact[] = [];
  let reads = 0;
  let heldBy: string | undefined;
  for (const commit of await listCommits(runner, root, options)) {
    const { sha, parents } = commit;
    const { paths, links } = await readChanges(runner, root, commit);
    if (!needs({ parents, paths, links })) {
      facts.push({
        sha,
        parents,
        paths,
        links,
        unread: [],
        pullRequests: [],
        runs: [],
      });
      continue;
    }
    const reason = notReadReason(sha, heldBy, policy, reads);
    if (reason !== undefined) {
      facts.push({
        sha,
        parents,
        paths,
        links,
        unread: [reason],
        pullRequests: [],
        runs: [],
      });
      continue;
    }
    const pulls = await readPullRequests(get, repo, sha);
    const checks = await readCheckRuns(get, repo, sha);
    reads += 1;
    const fact: CommitFact = {
      sha,
      parents,
      paths,
      links,
      unread: [...pulls.unread, ...checks.unread],
      pullRequests: pulls.pullRequests,
      runs: checks.runs,
    };
    facts.push(fact);
    if (heldBy === undefined && policy.held?.(fact) === true) {
      heldBy = sha;
    }
  }
  return facts;
}
