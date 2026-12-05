import { factoryShare, type FactoryShare } from "../goal/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  criticalOrderOn,
  factoryBudgetOn,
  type ReadyItem,
} from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  applyFactoryBudget,
  criticalFirst,
  recordFactoryBudgetFor,
  type Budgeted,
} from "./queue-factory-apply.js";
import { QueueError } from "./queue-error.js";
import {
  guardrailModeOf,
  type FlowLimitsOutcome,
} from "./queue-flow-limits.js";
import { listRows, repoName } from "./queue-gh.js";

const READ_CAP = 200;
const FACTORY_BUDGET_RULE = "factory-budget";

export type FactoryBudget = FactoryShare &
  Budgeted<ReadyItem> & { readonly mode: FlowLimitsOutcome["mode"] };

interface BudgetInput {
  readonly issues: Parameters<typeof factoryShare>[0];
  readonly ready: readonly ReadyItem[];
  readonly record: boolean;
}

export async function factoryBudgetFor(
  context: CommandContext,
  root: string,
  { issues, ready, record }: BudgetInput,
): Promise<FactoryBudget | undefined> {
  if (!(await factoryBudgetOn(context.deps.fs, root))) {
    return undefined;
  }
  const mode = await guardrailModeOf(context, FACTORY_BUDGET_RULE);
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
  const { kept, refused } = applyFactoryBudget(ready, labels, share);
  const budget: FactoryBudget = {
    mode,
    ...share,
    kept: mode === "enforce" ? kept : [...ready],
    refused,
  };
  if (record) {
    await recordFactoryBudgetFor(context, budget, ready);
  }
  return budget;
}

export async function criticalFirstFor(
  context: CommandContext,
  root: string,
  ready: readonly ReadyItem[],
  labels: ReadonlyMap<number, readonly string[]>,
  critical: ReadonlySet<number>,
): Promise<ReadyItem[]> {
  const { fs } = context.deps;
  const on =
    (await factoryBudgetOn(fs, root)) && (await criticalOrderOn(fs, root));
  return on ? criticalFirst(ready, labels, critical) : [...ready];
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

export function factoryBudgetLine(budget: FactoryBudget): string {
  const { mode, share, factory, inFlight, limit, refused } = budget;
  const listed = refused.map((number) => `#${number}`).join(", ");
  const verb =
    mode === "enforce"
      ? "Refused as factory tickets at the limit"
      : "Would refuse as factory tickets at the limit (audit, still listed)";
  const outcome =
    refused.length === 0 ? "Refused: none." : `${verb}: ${listed}.`;
  return `Factory budget: factory share ${share === null ? "none" : percent(share)} (${factory} of ${inFlight} in flight), limit ${percent(limit)}. ${outcome}`;
}
