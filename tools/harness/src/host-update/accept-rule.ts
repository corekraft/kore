import {
  CHECK_WORKFLOW_PREFIX,
  HOST_INPUT_PREFIXES,
  MAIN_BRANCH,
  ROLES_PREFIX,
  ROOT_APPLY_ROLES,
  UPDATER_PATHS,
} from "./allowlist.js";

export interface PullRequestFact {
  base: string;
  mergeCommitSha: string;
  mergedBy: string | undefined;
}

export interface CommitFact {
  sha: string;
  paths: readonly string[];
  pullRequests: readonly PullRequestFact[];
  checks: Readonly<Record<string, string>>;
}

export interface RuleInput {
  commits: readonly CommitFact[];
  requiredChecks: readonly string[];
  judge: string;
}

export interface CommitVerdict {
  sha: string;
  hostInput: boolean;
  held: boolean;
  reasons: string[];
}

export interface RangeVerdict {
  accepted: boolean;
  head: string | undefined;
  commits: CommitVerdict[];
  held: CommitVerdict[];
}

const startsWithAny = (path: string, prefixes: readonly string[]): boolean =>
  prefixes.some((prefix) => path.startsWith(prefix));

const isUpdater = (path: string): boolean => startsWithAny(path, UPDATER_PATHS);

const isHostInput = (path: string): boolean =>
  startsWithAny(path, HOST_INPUT_PREFIXES) || isUpdater(path);

export const touchesHostInput = (paths: readonly string[]): boolean =>
  paths.some(isHostInput);

const isAllowedRole = (path: string): boolean =>
  ROOT_APPLY_ROLES.some((role) => path.startsWith(`${ROLES_PREFIX}${role}/`));

function provenanceReasons(commit: CommitFact, judge: string): string[] {
  const merged = commit.pullRequests.find(
    (pr) => pr.base === MAIN_BRANCH && pr.mergeCommitSha === commit.sha,
  );
  if (merged === undefined) {
    return [
      "is not the merge of a pull request into main: a direct push or another merge holds it",
    ];
  }
  if (merged.mergedBy !== judge) {
    return [`merged by ${merged.mergedBy ?? "nobody"}, not the judge ${judge}`];
  }
  return [];
}

function checkReasons(
  commit: CommitFact,
  required: readonly string[],
): string[] {
  return required.flatMap((name) => {
    const conclusion = commit.checks[name];
    if (conclusion === undefined) {
      return [`has no run of required check ${name} on the commit`];
    }
    if (conclusion !== "success") {
      return [`required check ${name} is ${conclusion}, not success`];
    }
    return [];
  });
}

function pathReasons(paths: readonly string[]): string[] {
  const reasons: string[] = [];
  if (paths.some((path) => path.startsWith(CHECK_WORKFLOW_PREFIX))) {
    reasons.push(
      "changes a check workflow and a host input together, so the required checks cannot vouch for it",
    );
  }
  for (const path of paths) {
    if (isUpdater(path)) {
      reasons.push(`changes the updater itself: ${path}`);
    } else if (isHostInput(path) && !isAllowedRole(path)) {
      reasons.push(
        `changes ${path}, which the root apply does not allow; only the roles ${ROOT_APPLY_ROLES.join(", ")} may change`,
      );
    }
  }
  return reasons;
}

function judgeCommit(commit: CommitFact, input: RuleInput): CommitVerdict {
  if (!touchesHostInput(commit.paths)) {
    return { sha: commit.sha, hostInput: false, held: false, reasons: [] };
  }
  const reasons = [
    ...provenanceReasons(commit, input.judge),
    ...checkReasons(commit, input.requiredChecks),
    ...pathReasons(commit.paths),
  ];
  return {
    sha: commit.sha,
    hostInput: true,
    held: reasons.length > 0,
    reasons,
  };
}

export function judgeRange(input: RuleInput): RangeVerdict {
  const commits = input.commits.map((commit) => judgeCommit(commit, input));
  const held = commits.filter((commit) => commit.held);
  return {
    accepted: held.length === 0,
    head: input.commits[input.commits.length - 1]?.sha,
    commits,
    held,
  };
}
