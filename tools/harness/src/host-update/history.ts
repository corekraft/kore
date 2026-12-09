import type { Runner } from "../runtime/index.js";
import { needsGitHubFacts, type CommitFact } from "./accept-rule.js";
import { listCommits, readChanges, type ReadOptions } from "./git-history.js";
import {
  readCheckRuns,
  readPullRequests,
  readRepositoryName,
} from "./github-facts.js";

export async function readCommitFacts(
  runner: Runner,
  root: string,
  options: ReadOptions,
): Promise<CommitFact[]> {
  const repo = await readRepositoryName(runner, root);
  const facts: CommitFact[] = [];
  for (const commit of await listCommits(runner, root, options)) {
    const { sha, parents } = commit;
    const { paths, links } = await readChanges(runner, root, commit);
    if (!needsGitHubFacts({ parents, paths, links })) {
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
    const pulls = await readPullRequests(runner, root, repo, sha);
    const checks = await readCheckRuns(runner, root, repo, sha);
    facts.push({
      sha,
      parents,
      paths,
      links,
      unread: [...pulls.unread, ...checks.unread],
      pullRequests: pulls.pullRequests,
      runs: checks.runs,
    });
  }
  return facts;
}
