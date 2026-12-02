export const REPO = "corekraft/kore";

export const SKIP_PR_LABEL = "autorelease: pending";

export const FACTORY_ISSUES: ReadonlySet<number> = new Set([
  1988, 1989, 2019, 2020, 2021, 2022, 2023,
]);
export const FACTORY_PRS: ReadonlySet<number> = new Set([1983]);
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

const firstWithPrefix = (labels: readonly string[], prefix: string) =>
  [...labels].sort().find((label) => label.startsWith(prefix));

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

export function priorityOf(item: { pr: boolean; owner: boolean }): 0 | 1 | 2 {
  if (item.pr) {
    return 0;
  }
  return item.owner ? 1 : 2;
}

export function prRefs(body: string): number[] {
  return [...body.matchAll(/(?:Refs|Closes|Fixes) #(\d+)/g)].map((match) =>
    Number(match[1]),
  );
}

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

export function prDescription(number: number, mergeState: string): string {
  const step = NEXT_STEP[mergeState] ?? DEFAULT_STEP;
  return (
    `Land https://github.com/${REPO}/pull/${number} (merge state ${mergeState} at sync): ${step}. ` +
    "Read the PR comments and its issue's comments first."
  );
}
