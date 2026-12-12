import {
  provenanceReasons,
  runReasons,
  type CommitChange,
  type CommitFact,
} from "./accept-rule.js";
import { INERT_PREFIX, SETTINGS_PREFIXES } from "./allowlist.js";

export const CHECK_WORKFLOW_PREFIX = ".github/";
export const VERSIONS_PATH = "infra/catalog/versions.yaml";

export type RolloutState = "accept" | "hold" | "skip";

export interface RolloutCommitVerdict {
  sha: string;
  verdict: RolloutState;
  reasons: string[];
}

export interface RolloutInput {
  commits: readonly CommitFact[];
  judge: string;
  hostChanges: readonly string[];
  chartChanges: readonly string[];
  accepted?: string | undefined;
  head?: string | undefined;
}

export interface RolloutVerdict {
  verdict: RolloutState;
  head: string | undefined;
  commits: RolloutCommitVerdict[];
  safeThrough: string | undefined;
}

const isInert = (path: string): boolean =>
  path.startsWith(INERT_PREFIX) &&
  !SETTINGS_PREFIXES.some((prefix) => path.startsWith(prefix));

export const startsRollout = (change: CommitChange): boolean =>
  change.paths.some((path) => !isInert(path));

function pathReasons(paths: readonly string[]): string[] {
  const check = paths.find((path) => path.startsWith(CHECK_WORKFLOW_PREFIX));
  const clusterInput = paths.find(
    (path) => !isInert(path) && !path.startsWith(CHECK_WORKFLOW_PREFIX),
  );
  return [
    ...(check !== undefined && clusterInput !== undefined
      ? [
          `changes the check workflow file ${check} and the cluster input ${clusterInput} together`,
        ]
      : []),
    ...(paths.includes(VERSIONS_PATH)
      ? [`changes the version pins in ${VERSIONS_PATH}`]
      : []),
  ];
}

export function judgeCommit(
  commit: CommitFact,
  judge: string,
): RolloutCommitVerdict {
  if (!startsRollout(commit)) {
    return { sha: commit.sha, verdict: "skip", reasons: [] };
  }
  const reasons = [
    ...commit.unread,
    ...provenanceReasons(commit, judge),
    ...runReasons(commit),
    ...pathReasons(commit.paths),
  ];
  return {
    sha: commit.sha,
    verdict: reasons.length > 0 ? "hold" : "accept",
    reasons,
  };
}

function headReasons({ hostChanges, chartChanges }: RolloutInput): string[] {
  return [
    ...(hostChanges.length > 0
      ? [`the host does not have these changes yet: ${hostChanges.join(", ")}`]
      : []),
    ...(chartChanges.length > 0
      ? [
          `these chart files differ from the release tag: ${chartChanges.join(", ")}. A newer release clears this hold`,
        ]
      : []),
  ];
}

function safeThroughOf(
  verdicts: readonly RolloutCommitVerdict[],
  accepted: string | undefined,
): string | undefined {
  let safe = accepted;
  for (const verdict of verdicts) {
    if (verdict.verdict === "hold") {
      return safe;
    }
    safe = verdict.sha;
  }
  return safe;
}

export function judgeRollout(input: RolloutInput): RolloutVerdict {
  const verdicts = input.commits.map((commit) =>
    judgeCommit(commit, input.judge),
  );
  const head = input.head ?? input.commits[input.commits.length - 1]?.sha;
  const safeThrough = safeThroughOf(verdicts, input.accepted);
  const reasons = headReasons(input);
  if (verdicts.length === 0) {
    return head === undefined || reasons.length === 0
      ? { verdict: "skip", head, commits: [], safeThrough }
      : {
          verdict: "hold",
          head,
          commits: [{ sha: head, verdict: "hold", reasons }],
          safeThrough,
        };
  }
  if (verdicts.every((verdict) => verdict.verdict === "skip")) {
    return { verdict: "skip", head, commits: verdicts, safeThrough };
  }
  const commits = verdicts.map((verdict, index): RolloutCommitVerdict =>
    index === verdicts.length - 1 && reasons.length > 0
      ? {
          ...verdict,
          verdict: "hold",
          reasons: [...verdict.reasons, ...reasons],
        }
      : verdict,
  );
  return {
    verdict: commits.some((verdict) => verdict.verdict === "hold")
      ? "hold"
      : "accept",
    head,
    commits,
    safeThrough,
  };
}
