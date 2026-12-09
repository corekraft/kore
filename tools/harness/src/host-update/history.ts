import type { Runner } from "../runtime/index.js";
import { touchesHostInput, type CommitFact } from "./accept-rule.js";
import { listCommits, readChanges, type ReadOptions } from "./git-history.js";
import {
  readChecks,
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
    if (!touchesHostInput(paths)) {
      facts.push({
        sha,
        parents,
        paths,
        links,
        unread: [],
        pullRequests: [],
        checks: {},
      });
      continue;
    }
    const pulls = await readPullRequests(runner, root, repo, sha);
    const runs = await readChecks(runner, root, repo, sha);
    facts.push({
      sha,
      parents,
      paths,
      links,
      unread: [...pulls.unread, ...runs.unread],
      pullRequests: pulls.pullRequests,
      checks: runs.checks,
    });
  }
  return facts;
}
