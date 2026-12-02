/**
 * The merge queue planner (plan 18, Step 6). Pure: the caller reads the open pull requests, their
 * approval and evidence and each issue's computed priority, and passes them in. Nothing here
 * reads GitHub or the ranking, and nothing merges: `queue merge` lands the planned pull request
 * through `judge merge`.
 */
import { readyOrder, type ReadyItem } from "./lanes-ready.js";

/** One open pull request as the planner sees it. */
export interface QueuedPr {
  readonly number: number;
  /** The pull request's head commit, full SHA. */
  readonly head: string;
  readonly approved: boolean;
  /** The head is behind main, so main must be merged in and the head changes. */
  readonly behindMain: boolean;
  /** The head the pull request's evidence was written for; undefined when it has none yet. */
  readonly evidenceHead: string | undefined;
  /** The issue the pull request refers to; undefined when it names none. */
  readonly issue: number | undefined;
  /**
   * An unapproved pull request whose judge precheck is ready except coverage: CI, scan, evidence and
   * principles review pass at the head, and coverage is the one check missing (no full run for it yet).
   */
  readonly readyExceptCoverage: boolean;
  /** A full.yml run for the head is queued or running, so a second dispatch would duplicate it. */
  readonly fullRunInFlight: boolean;
}

export interface MergeQueueInput {
  readonly prs: readonly QueuedPr[];
  /** Each issue's computed priority, keyed by issue number; a pull request whose issue is not listed has none. */
  readonly priorities: ReadonlyMap<number, ReadyItem>;
  /** Whether the repository has a product ranking: the order is lanes-ready's rule for it. */
  readonly ranked: boolean;
}

export type QueueAction =
  "merge-main" | "wait-evidence" | "dispatch-full" | "land" | "skip";

export interface QueueStep {
  readonly pr: number;
  readonly action: QueueAction;
  readonly reason: string;
}

export interface MergeQueuePlan {
  /** One step per pull request, in priority order. */
  readonly steps: readonly QueueStep[];
  /** The one pull request that lands this step, or undefined when none may. */
  readonly landing: number | undefined;
}

const LANDS = "approved, current, and proven at the head";
const DISPATCH =
  "CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head";
const IN_FLIGHT = "full run already in flight for the head: no second dispatch";

/**
 * What an unapproved pull request gets: a full dispatch when its precheck is ready except coverage
 * and no run is in flight for its head, so judge approve can see a green full run; otherwise it waits
 * for approval, as before.
 */
function unapprovedActionOf(pr: QueuedPr): {
  action: QueueAction;
  reason: string;
} {
  if (!pr.readyExceptCoverage) {
    return { action: "skip", reason: "not approved" };
  }
  if (pr.fullRunInFlight) {
    return { action: "skip", reason: IN_FLIGHT };
  }
  return { action: "dispatch-full", reason: DISPATCH };
}

/** What a pull request needs before it may land, before the one-land-per-step rule applies. */
function actionOf(pr: QueuedPr): { action: QueueAction; reason: string } {
  if (!pr.approved) {
    return unapprovedActionOf(pr);
  }
  if (pr.behindMain) {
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
  return { action: "land", reason: LANDS };
}

/**
 * Computed priority order: lanes-ready's order over each pull request's issue, with a pull request
 * whose issue has no priority after every one that has one, and then by pull request number.
 */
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

/**
 * The plan for the queue: every pull request in computed priority order, with its next action. Only
 * the first pull request that may land lands this step; every later one waits behind it.
 */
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
