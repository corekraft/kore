export const MAIN_RED_FLAG = "main-red-gate";
export const MAIN_RED_RULE = "main-red";
export const CHECK_WORKFLOW = "check.yml";

export interface PushRun {
  id: number;
  status: string;
  conclusion: string | null;
  headSha: string;
  url: string;
  attempt: number;
}

export type RedReason = "failed" | "running" | "unknown";

export interface RedRun {
  run: PushRun;
  reason: RedReason;
}

const FAILED_CONCLUSIONS = new Set([
  "failure",
  "timed_out",
  "cancelled",
  "startup_failure",
  "action_required",
]);

const VERB: Record<RedReason, string> = {
  failed: "failed",
  running: "is still running",
  unknown: "ended with an unknown conclusion",
};

const REPAIR_LINE = /^Repairs: (\d+)$/gm;
const FIRST_ATTEMPT = 1;
const FULL_RUN_CLEAR = "gh workflow run full.yml --ref main";

function reasonOf(run: PushRun): RedReason | undefined {
  if (run.status !== "completed") {
    return run.attempt === FIRST_ATTEMPT ? undefined : "running";
  }
  if (run.conclusion === "success") {
    return undefined;
  }
  if (run.conclusion !== null && FAILED_CONCLUSIONS.has(run.conclusion)) {
    return "failed";
  }
  return "unknown";
}

export function redRunsOf(runs: readonly PushRun[]): RedRun[] {
  return runs.flatMap((run) => {
    const reason = reasonOf(run);
    return reason === undefined ? [] : [{ run, reason }];
  });
}

export function repairsOf(body: string): number[] {
  return [...body.matchAll(REPAIR_LINE)].map((match) => Number(match[1]));
}

function runLine({ run, reason }: RedRun): string {
  return `The check run ${run.id} of commit ${run.headSha.slice(0, 7)} on main ${VERB[reason]}: ${run.url}.`;
}

export function redSummaryOf(red: readonly RedRun[]): string {
  return `main is red. ${red.map(runLine).join(" ")}`;
}

export function fixOf(red: readonly RedRun[], repo: string): string {
  const rerunIds = red
    .filter((entry) => entry.reason !== "running")
    .map((entry) => entry.run.id);
  const waitIds = red
    .filter((entry) => entry.reason === "running")
    .map((entry) => entry.run.id);
  const fixes: string[] = [];
  if (rerunIds.length > 0) {
    const reruns = rerunIds
      .map((id) => `rerun run ${id} with \`gh run rerun ${id} --repo ${repo}\``)
      .join(", ");
    const repairs = rerunIds.map((id) => `\`Repairs: ${id}\``).join(", ");
    const noun = rerunIds.length === 1 ? "line" : "lines";
    fixes.push(
      reruns,
      `open a pull request whose body has the ${noun} ${repairs} and whose full run passes on its head`,
      `while main stays red, have a person dispatch \`${FULL_RUN_CLEAR}\` and let it pass`,
    );
  }
  if (waitIds.length > 0) {
    fixes.push(`wait for run ${waitIds.join(", ")} to finish`);
  }
  return fixes.join("; or ");
}

export interface GroupRun {
  readonly run: PushRun;
  readonly commits: readonly string[];
}

export interface RedCommit {
  readonly commit: string;
  readonly run: PushRun;
  readonly reason: RedReason;
}

export function groupRedCommitsOf(
  groups: readonly GroupRun[],
  groupRunOn: boolean,
): RedCommit[] {
  if (!groupRunOn) {
    return [];
  }
  return groups.flatMap(({ run, commits }) => {
    const reason = reasonOf(run);
    if (reason === undefined) {
      return [];
    }
    const covered = [...new Set([...commits, run.headSha])];
    return covered.map((commit) => ({ commit, run, reason }));
  });
}

export function refusalOf(
  red: readonly RedRun[],
  pr: number,
  repo: string,
  rerun: string,
): string {
  return `${redSummaryOf(red)} PR #${pr} was not merged. Fix it: ${fixOf(red, repo)}. Then rerun \`${rerun}\`. Check the red state with \`harness main-red status\`.`;
}
