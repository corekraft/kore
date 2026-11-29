// Placement helpers for `lanes sync`: which lane an item joins, its priority,
// which items are expedited, and the text bd carries. Pure: no process, gh or
// bd call. Plan 18 Step 3 (infra/plans/18-product-lanes.md), ported from the
// reference script ~/lanes/bd-sync.py, with its spec-to-lane map removed: an
// item is placed by its labels only.

export const REPO = "corekraft/kore";

/** A PR carrying this label is release work, the owner's, and never placed. */
export const SKIP_PR_LABEL = "autorelease: pending";

/** The factory lane: the tickets and PR the factory order names (owner, 2026-11-28). */
export const FACTORY_ISSUES: ReadonlySet<number> = new Set([
  1988, 1989, 2019, 2020, 2021, 2022, 2023,
]);
export const FACTORY_PRS: ReadonlySet<number> = new Set([1983]);
/** The factory order, as bd ids: each item waits on these. */
export const FACTORY_DEPS: Readonly<Record<number, readonly string[]>> = {
  1988: ["kore-pr1983"],
  1989: ["kore-pr1983"],
  2019: ["kore-pr1983"],
  2020: ["kore-2019"],
  2021: ["kore-2019"],
  2022: ["kore-2019"],
  2023: ["kore-2019"],
};

const OWNER_LABELS = ["ready-for-human", "needs-info"];

/** A GitHub issue as the graph sees it: its labels and its native blocked-by links. */
export interface GraphNode {
  number: number;
  labels: readonly string[];
  blockedBy: readonly { number: number; state: "OPEN" | "CLOSED" }[];
}

/** The first label, in sorted order, with the prefix; the sort keeps the choice stable. */
const firstWithPrefix = (labels: readonly string[], prefix: string) =>
  [...labels].sort().find((label) => label.startsWith(prefix));

/**
 * The lane an item joins, by its labels: a `product-<name>` label wins, then a
 * `plan18-<topic>` label, then the factory set. Undefined leaves it unplaced.
 * The lane is the label's full name (`product-backup`, `plan18-graph`).
 */
export function laneOf(
  number: number,
  labels: readonly string[],
): string | undefined {
  const product = firstWithPrefix(labels, "product-");
  if (product !== undefined) {
    return product;
  }
  const plan = firstWithPrefix(labels, "plan18-");
  if (plan !== undefined) {
    return plan;
  }
  return FACTORY_ISSUES.has(number) ? "factory" : undefined;
}

export const isOwnerGated = (labels: readonly string[]): boolean =>
  labels.some((label) => OWNER_LABELS.includes(label));

/** P0 for a PR, P1 for an owner-gated or expedited ticket, P2 for any other ticket. */
export function priorityOf(item: {
  pr: boolean;
  owner: boolean;
  expedite: boolean;
}): 0 | 1 | 2 {
  if (item.pr) {
    return 0;
  }
  return item.owner || item.expedite ? 1 : 2;
}

/**
 * The plan-18 tickets that gate three or more open tickets, transitively. A
 * blocker counts only when it is open and in the input.
 */
export function expediteSet(nodes: readonly GraphNode[]): ReadonlySet<number> {
  const open = new Set(nodes.map((node) => node.number));
  const dependents = new Map<number, number[]>();
  for (const node of nodes) {
    for (const blocker of node.blockedBy) {
      if (blocker.state === "OPEN" && open.has(blocker.number)) {
        dependents.set(blocker.number, [
          ...(dependents.get(blocker.number) ?? []),
          node.number,
        ]);
      }
    }
  }
  const gatesThree = (start: number): boolean => {
    const seen = new Set<number>();
    const stack = [start];
    while (stack.length > 0) {
      const current = stack.pop() ?? start;
      for (const next of dependents.get(current) ?? []) {
        if (next !== start && !seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    return seen.size >= 3;
  };
  return new Set(
    nodes
      .filter(
        (node) => node.labels.includes("plan-18") && gatesThree(node.number),
      )
      .map((node) => node.number),
  );
}

/** The issue number of every `Refs`, `Closes` or `Fixes` reference in a PR body, in order. */
export function prRefs(body: string): number[] {
  return [...body.matchAll(/(?:Refs|Closes|Fixes) #(\d+)/g)].map((match) =>
    Number(match[1]),
  );
}

/** The description bd carries for an issue; an owner-gated one names the owner step. */
export function issueDescription(number: number, owner: boolean): string {
  const base =
    `GitHub issue https://github.com/${REPO}/issues/${number}. Read it and every comment before work; ` +
    "GitHub is the source of truth.";
  if (!owner) {
    return base;
  }
  return (
    `${base} Owner-gated: do every step short of the owner action (wizard script for kore-vps, one-page choice ` +
    "with the advisor's recommendation for a reserved decision, pinned-head summary for a ruling), post it " +
    "on the issue, then `bd update <id> --status blocked` and tell kore-lanes."
  );
}

const NEXT_STEP: Readonly<Record<string, string>> = {
  DIRTY:
    "merge origin/main into the branch (never rebase), fix conflicts, push, pr check",
  BEHIND: "merge origin/main into the branch, push, pr check",
};
const DEFAULT_STEP =
  "review run, judge precheck, judge pane approves, coordinator runs judge merge";

/** The description bd carries for a PR, naming the next step its merge state allows. */
export function prDescription(number: number, mergeState: string): string {
  const step = NEXT_STEP[mergeState] ?? DEFAULT_STEP;
  return (
    `Land https://github.com/${REPO}/pull/${number} (merge state ${mergeState} at sync): ${step}. ` +
    "Read the PR comments and its issue's comments first."
  );
}
