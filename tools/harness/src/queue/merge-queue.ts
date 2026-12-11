import { readyOrder, type ReadyItem } from "./lanes-ready.js";

export interface QueuedPr {
  readonly number: number;
  readonly head: string;
  readonly approved: boolean;
  readonly held?: boolean;
  readonly behindMain: boolean;
  readonly release?: boolean;
  readonly evidenceHead: string | undefined;
  readonly issue: number | undefined;
  readonly readyExceptCoverage: boolean;
  readonly fullRunInFlight: boolean;
  readonly pendingChecks?: readonly string[];
}

export interface MergeQueueInput {
  readonly prs: readonly QueuedPr[];
  readonly priorities: ReadonlyMap<number, ReadyItem>;
  readonly ranked: boolean;
}

export type QueueAction =
  | "merge-main"
  | "wait-evidence"
  | "wait-checks"
  | "dispatch-full"
  | "land"
  | "skip";

export interface QueueStep {
  readonly pr: number;
  readonly action: QueueAction;
  readonly reason: string;
}

export interface MergeQueuePlan {
  readonly steps: readonly QueueStep[];
  readonly landing: number | undefined;
}

const LANDS = "approved, current, and proven at the head";
const DISPATCH =
  "CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head";
const IN_FLIGHT = "full run already in flight for the head: no second dispatch";
const HELD =
  "the judge sent this head back: the judge must judge the head again, and approve it only if it passes";

function unapprovedActionOf(pr: QueuedPr): {
  action: QueueAction;
  reason: string;
} {
  if (!pr.readyExceptCoverage) {
    return { action: "skip", reason: pr.held === true ? HELD : "not approved" };
  }
  if (pr.fullRunInFlight) {
    return { action: "skip", reason: IN_FLIGHT };
  }
  return { action: "dispatch-full", reason: DISPATCH };
}

function actionOf(pr: QueuedPr): { action: QueueAction; reason: string } {
  if (!pr.approved) {
    return unapprovedActionOf(pr);
  }
  if (pr.behindMain && pr.release !== true) {
    return {
      action: "merge-main",
      reason: "behind main: merge origin/main in, then rerun the evidence",
    };
  }
  if (pr.evidenceHead === undefined) {
    return { action: "wait-evidence", reason: "no evidence for the head yet" };
  }
  if (pr.evidenceHead !== pr.head) {
    return {
      action: "wait-evidence",
      reason: "evidence is older than the head: rerun pr evidence at the head",
    };
  }
  if (pr.pendingChecks !== undefined && pr.pendingChecks.length > 0) {
    return {
      action: "wait-checks",
      reason: `required check pending at the head: ${pr.pendingChecks.join(", ")}. The queue lands the head once they pass.`,
    };
  }
  return { action: "land", reason: LANDS };
}

function byPriority(
  priorities: ReadonlyMap<number, ReadyItem>,
  ranked: boolean,
): (a: QueuedPr, b: QueuedPr) => number {
  const compare = readyOrder(ranked);
  const itemOf = (pr: QueuedPr): ReadyItem | undefined =>
    pr.issue === undefined ? undefined : priorities.get(pr.issue);
  return (a, b) => {
    const itemA = itemOf(a);
    const itemB = itemOf(b);
    if (itemA !== undefined && itemB !== undefined) {
      return compare(itemA, itemB) || a.number - b.number;
    }
    if (itemA !== undefined) {
      return -1;
    }
    if (itemB !== undefined) {
      return 1;
    }
    return a.number - b.number;
  };
}

export function planMergeQueue(input: MergeQueueInput): MergeQueuePlan {
  const ordered = [...input.prs].sort(
    byPriority(input.priorities, input.ranked),
  );
  const steps: QueueStep[] = [];
  let landing: number | undefined;
  for (const pr of ordered) {
    const { action, reason } = actionOf(pr);
    if (action !== "land") {
      steps.push({ pr: pr.number, action, reason });
    } else if (landing === undefined) {
      landing = pr.number;
      steps.push({ pr: pr.number, action, reason });
    } else {
      steps.push({
        pr: pr.number,
        action: "skip",
        reason: `queued behind #${landing}: one land per step`,
      });
    }
  }
  return { steps, landing };
}
