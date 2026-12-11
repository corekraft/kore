import {
  ACTIONS_APP,
  APPLY_PREFIXES,
  INERT_PREFIX,
  MAIN_BRANCH,
  REQUIRED_RUNS,
  SETTINGS_PREFIXES,
} from "./allowlist.js";

export interface PullRequestFact {
  base: string;
  mergeCommitSha: string;
  mergedBy: string | undefined;
}

export interface CheckRunFact {
  job: string;
  conclusion: string;
  app: string | undefined;
  sha: string | undefined;
  workflow: string | undefined;
  event: string | undefined;
  branch: string | undefined;
}

export interface CommitChange {
  parents: readonly string[];
  paths: readonly string[];
  links: readonly string[];
}

export interface CommitFact extends CommitChange {
  sha: string;
  unread: readonly string[];
  pullRequests: readonly PullRequestFact[];
  runs: readonly CheckRunFact[];
}

export interface RuleInput {
  applied: string | undefined;
  commits: readonly CommitFact[];
  judge: string;
}

export interface CommitVerdict {
  sha: string;
  apply: boolean;
  held: boolean;
  reasons: string[];
}

export interface RangeVerdict {
  accepted: boolean;
  head: string | undefined;
  reasons: string[];
  commits: CommitVerdict[];
  held: CommitVerdict[];
}

const startsWithAny = (path: string, prefixes: readonly string[]): boolean =>
  prefixes.some((prefix) => path.startsWith(prefix));

const isApply = (path: string): boolean => startsWithAny(path, APPLY_PREFIXES);

const isInert = (path: string): boolean =>
  path.startsWith(INERT_PREFIX) && !startsWithAny(path, SETTINGS_PREFIXES);

function changeReasons({ parents, paths, links }: CommitChange): string[] {
  const merge =
    parents.length > 1
      ? [
          `is a merge commit with ${parents.length} parents, so one pull request and its checks do not vouch for all that it brings`,
        ]
      : [];
  return [
    ...merge,
    ...links.map(
      (path) =>
        `changes a symlink or submodule at ${path}, whose content the rule does not read`,
    ),
    ...paths
      .filter((path) => !isApply(path) && !isInert(path))
      .map(
        (path) =>
          `changes ${path}, which is on neither the apply list nor the inert list`,
      ),
  ];
}

export const needsGitHubFacts = (change: CommitChange): boolean =>
  change.paths.some(isApply) && changeReasons(change).length === 0;

export function provenanceReasons(commit: CommitFact, judge: string): string[] {
  const merged = commit.pullRequests.filter(
    (pr) => pr.base === MAIN_BRANCH && pr.mergeCommitSha === commit.sha,
  );
  if (merged.length === 0) {
    return [
      "is not the merge of a pull request into main: a direct push or another merge holds it",
    ];
  }
  return merged
    .filter((pr) => pr.mergedBy !== judge)
    .map(
      (pr) => `merged by ${pr.mergedBy ?? "nobody"}, not the judge ${judge}`,
    );
}

export function runReasons({ sha, runs }: CommitFact): string[] {
  const unsuccessful = runs
    .filter(
      (run) =>
        run.conclusion !== "success" &&
        REQUIRED_RUNS.some(({ job }) => job === run.job),
    )
    .map(
      (run) =>
        `check run ${run.job} from ${run.workflow ?? "no known workflow"} of app ${run.app ?? "unknown"} is ${run.conclusion}, not success`,
    );
  const missing = REQUIRED_RUNS.filter(
    ({ workflow, job }) =>
      !runs.some(
        (run) =>
          run.job === job &&
          run.workflow === workflow &&
          run.app === ACTIONS_APP &&
          run.event === "push" &&
          run.branch === MAIN_BRANCH &&
          run.sha === sha,
      ),
  ).map(
    ({ workflow, job }) =>
      `has no run of job ${job} of ${workflow} from the GitHub Actions app, for a push to ${MAIN_BRANCH}, on the commit`,
  );
  return [...unsuccessful, ...missing];
}

function judgeCommit(commit: CommitFact, judge: string): CommitVerdict {
  const vouched = needsGitHubFacts(commit)
    ? [...provenanceReasons(commit, judge), ...runReasons(commit)]
    : [];
  const reasons = [...commit.unread, ...changeReasons(commit), ...vouched];
  return {
    sha: commit.sha,
    apply: commit.paths.some(isApply),
    held: reasons.length > 0,
    reasons,
  };
}

export function judgeRange({
  applied,
  commits,
  judge,
}: RuleInput): RangeVerdict {
  const verdicts = commits.map((commit) => judgeCommit(commit, judge));
  const held = verdicts.filter((verdict) => verdict.held);
  const reasons =
    applied === undefined
      ? [
          "no applied commit is given, so nothing records what the host runs; pass it with --since",
        ]
      : [];
  return {
    accepted: held.length === 0 && reasons.length === 0,
    head: commits[commits.length - 1]?.sha,
    reasons,
    commits: verdicts,
    held,
  };
}
