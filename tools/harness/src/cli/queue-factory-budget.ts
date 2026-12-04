import { factoryShare, type FactoryShare } from "../goal/index.js";
import type { IssueInput } from "../plan/index.js";
import { linkedIssuesOf } from "../products/index.js";
import { factoryBudgetOn, type ReadyItem } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { applyFactoryBudget, type Budgeted } from "./queue-factory-apply.js";
import { QueueError } from "./queue-error.js";
import { listRows, repoName } from "./queue-gh.js";

const READ_CAP = 200;

export type FactoryBudget = FactoryShare & Budgeted<ReadyItem>;

interface BudgetInput {
  readonly issues: readonly IssueInput[];
  readonly ready: readonly ReadyItem[];
}

export async function factoryBudgetFor(
  context: CommandContext,
  root: string,
  { issues, ready }: BudgetInput,
): Promise<FactoryBudget | undefined> {
  if (!(await factoryBudgetOn(context.deps.fs, root))) {
    return undefined;
  }
  const pulls = await listRows(
    context,
    await repoName(context, root),
    root,
    ["pr", "list", "--state", "open", "--json", "number,body"],
    "PR list",
  );
  if (pulls.length >= READ_CAP) {
    throw new QueueError(
      `gh listed ${READ_CAP} open pull requests, the most this read takes, so the factory share could be wrong. Close or merge open pull requests, or page the read in tools/harness/src/cli/queue-factory-budget.ts, then rerun.`,
    );
  }
  const linked = new Set(
    pulls.flatMap(({ body }) =>
      linkedIssuesOf(typeof body === "string" ? body : ""),
    ),
  );
  const share = factoryShare(issues.filter(({ number }) => linked.has(number)));
  const labels = new Map(issues.map((issue) => [issue.number, issue.labels]));
  return { ...share, ...applyFactoryBudget(ready, labels, share) };
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

export function factoryBudgetLine(budget: FactoryBudget): string {
  const { share, factory, inFlight, limit, refused } = budget;
  const listed = refused.map((number) => `#${number}`).join(", ");
  const outcome =
    refused.length === 0
      ? "Refused: none."
      : `Refused as factory tickets at the limit: ${listed}.`;
  return `Factory budget: factory share ${share === null ? "none" : percent(share)} (${factory} of ${inFlight} in flight), limit ${percent(limit)}. ${outcome}`;
}
