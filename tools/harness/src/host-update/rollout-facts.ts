import type { Runner } from "../runtime/index.js";
import { RELEASE_TAG } from "./bare-clone.js";
import type { PathGetter } from "./github-facts.js";
import { readCommitFacts } from "./history.js";
import { CHART_PATHS } from "./rollout-chart-paths.js";
import {
  judgeCommit,
  judgeRollout,
  startsRollout,
  type RolloutVerdict,
} from "./rollout-rule.js";
import { HostUpdateReadError } from "./read-error.js";

export const HOSTS_PATH = "infra/hosts";

export interface RolloutRequest {
  main: string;
  since: string;
  release: string;
  hostApplied: string;
  judge: string;
  accepted?: string;
  readCap?: number;
}

const COMMIT_ID = /^[0-9a-f]{40}$/;

function refuseBadRequest({
  release,
  hostApplied,
  accepted,
  readCap,
}: RolloutRequest): void {
  if (!RELEASE_TAG.test(release)) {
    throw new HostUpdateReadError(
      `the release tag ${release} is not vX.Y.Z. Pass the tag of the newest release.`,
    );
  }
  if (!COMMIT_ID.test(hostApplied)) {
    throw new HostUpdateReadError(
      `the host applied commit ${hostApplied} is not a full commit id of 40 characters. Pass the text of /etc/kore-host-update/applied.`,
    );
  }
  if (accepted !== undefined && !COMMIT_ID.test(accepted)) {
    throw new HostUpdateReadError(
      `the accepted commit ${accepted} is not a full commit id of 40 characters. Pass the commit up to which the rollout is already accepted.`,
    );
  }
  if (readCap !== undefined && !(Number.isInteger(readCap) && readCap > 0)) {
    throw new HostUpdateReadError(
      `the read cap ${readCap} is not a whole number above zero. Pass the most commits to read from GitHub, or leave it out to read them all.`,
    );
  }
}

async function changedBetween(
  runner: Runner,
  root: string,
  from: string,
  head: string,
  paths: readonly string[],
): Promise<string[]> {
  const done = await runner.run(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", from, head, "--", ...paths],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new HostUpdateReadError(
      `could not compare ${from} with ${head}: ${done.stderr.trim() || "no output"}. Fetch origin with its tags, then rerun.`,
    );
  }
  return done.stdout.split("\0").filter((path) => path !== "");
}

export async function readRolloutVerdict(
  runner: Runner,
  root: string,
  request: RolloutRequest,
  source?: { get: PathGetter; repo: string },
): Promise<RolloutVerdict> {
  refuseBadRequest(request);
  const commits = await readCommitFacts(
    runner,
    root,
    { main: request.main, since: request.accepted ?? request.since },
    source,
    {
      needs: startsRollout,
      cap: request.readCap,
      held: (commit) => judgeCommit(commit, request.judge).verdict === "hold",
    },
  );
  const head = commits[commits.length - 1]?.sha ?? request.accepted;
  if (head === undefined) {
    return judgeRollout({
      commits,
      judge: request.judge,
      hostChanges: [],
      chartChanges: [],
    });
  }
  const hostChanges = await changedBetween(
    runner,
    root,
    request.hostApplied,
    head,
    [HOSTS_PATH],
  );
  const chartChanges = await changedBetween(
    runner,
    root,
    `refs/tags/${request.release}`,
    head,
    CHART_PATHS,
  );
  return judgeRollout({
    commits,
    judge: request.judge,
    head,
    accepted: request.accepted,
    hostChanges,
    chartChanges,
  });
}
