import { JUDGE_APP } from "./allowlist.js";
import {
  judgeRange,
  type CheckRunFact,
  type CommitFact,
  type RuleInput,
} from "./accept-rule.js";

export const CHECK = ".github/workflows/check.yml";
export const RELEASE = ".github/workflows/release.yaml";
export const NIGHTLY = ".github/workflows/nightly.yml";
export const ROLES = "infra/hosts/vps/roles";
export const BASE_FILE = `${ROLES}/base/files/sysctl.conf`;
export const NEOVIM_TEMPLATE = `${ROLES}/neovim/templates/init.lua.j2`;
export const BASE_TASK = `${ROLES}/base/tasks/main.yaml`;

export function run(
  sha: string,
  job: string,
  overrides: Partial<CheckRunFact> = {},
): CheckRunFact {
  return {
    job,
    conclusion: "success",
    app: "github-actions",
    sha,
    workflow: job === "release-gate" ? RELEASE : CHECK,
    event: "push",
    branch: "main",
    ...overrides,
  };
}

export const green = (sha: string) => [
  run(sha, "check"),
  run(sha, "scan"),
  run(sha, "release-gate"),
];

export function commit(
  sha: string,
  overrides: Partial<CommitFact> = {},
): CommitFact {
  return {
    sha,
    parents: ["parent"],
    paths: [BASE_FILE],
    links: [],
    unread: [],
    pullRequests: [{ base: "main", mergeCommitSha: sha, mergedBy: JUDGE_APP }],
    runs: green(sha),
    ...overrides,
  };
}

export const judge = (
  commits: CommitFact[],
  overrides: Partial<RuleInput> = {},
) =>
  judgeRange({
    applied: "applied",
    commits,
    judge: JUDGE_APP,
    ...overrides,
  });

export const reasonsOf = (one: CommitFact): string =>
  (judge([one]).held[0]?.reasons ?? []).join(" | ");
