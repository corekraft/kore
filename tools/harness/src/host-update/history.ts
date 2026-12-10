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

export async function readCommitFacts(
  runner: Runner,
  root: string,
  options: ReadOptions,
  source?: { get: PathGetter; repo: string },
  needs: (change: CommitChange) => boolean = needsGitHubFacts,
): Promise<CommitFact[]> {
  const { get, repo } = source ?? {
    get: ghPathGetter(runner, root),
    repo: await readRepositoryName(runner, root),
  };
  const facts: CommitFact[] = [];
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
    const pulls = await readPullRequests(get, repo, sha);
    const checks = await readCheckRuns(get, repo, sha);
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
