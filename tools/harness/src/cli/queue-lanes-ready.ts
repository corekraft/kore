import {
  GraphBuildError,
  GraphReadError,
  RankingError,
  buildWorkGraph,
  criticalPathOf,
  readGraphIssues,
  readRanking,
  type IssueInput,
  type Ranking,
  type WorkGraph,
} from "../plan/index.js";
import {
  flowLimitLines,
  flowLimitRows,
  lanesReady,
  type FlowLimitReport,
  type LimitMode,
  type ReadyItem,
} from "../queue/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { bdPriorities } from "./queue-bd.js";
import {
  criticalFirstFor,
  factoryBudgetFor,
  factoryBudgetLine,
  type FactoryBudget,
} from "./queue-factory-budget.js";
import { QueueError } from "./queue-error.js";
import {
  flowLimitsOutcome,
  type FlowLimitsOutcome,
} from "./queue-flow-limits.js";
import { repoName } from "./queue-gh.js";

const FAILED = 1;

function laneOperand({ operand }: CommandContext): string {
  if (operand === undefined || operand.trim() === "") {
    throw new QueueError(
      "Missing lane. Run `harness queue lanes-ready <lane> [--record]`, such as `harness queue lanes-ready plan18-graph`.",
    );
  }
  return operand;
}

export async function openIssues(
  context: CommandContext,
  root: string,
  platform?: string,
): Promise<IssueInput[]> {
  const repo = platform ?? (await repoName(context, root));
  try {
    return await readGraphIssues(context.deps.runner, repo, { kind: "open" });
  } catch (error) {
    if (error instanceof GraphReadError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

export function graphOf(issues: IssueInput[]): WorkGraph {
  try {
    return buildWorkGraph(issues);
  } catch (error) {
    if (error instanceof GraphBuildError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

export function productsOf(graph: WorkGraph): ReadonlyMap<number, string> {
  const products = new Map<number, string>();
  for (const node of graph.nodes.values()) {
    if (node.product !== undefined) {
      products.set(node.number, node.product);
    }
  }
  return products;
}

const NO_PRODUCT = "none";

function criticalProductsOf(graph: WorkGraph): ReadonlySet<number> {
  const products = productsOf(graph);
  const path = criticalPathOf(graph)?.tickets ?? [];
  return new Set(
    path.filter((number) => {
      const product = products.get(number);
      return product !== undefined && product !== NO_PRODUCT;
    }),
  );
}

export async function rankingOf(
  context: CommandContext,
): Promise<Ranking | null> {
  try {
    return await readRanking(context.deps);
  } catch (error) {
    if (error instanceof RankingError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

type LimitsView =
  | { mode: LimitMode; report: FlowLimitReport }
  | { mode: LimitMode; error: string };

function limitsViewOf(outcome: FlowLimitsOutcome): LimitsView {
  return "error" in outcome
    ? outcome
    : { mode: outcome.mode, report: flowLimitRows(outcome.limits) };
}

function limitLinesOf(limits: LimitsView): string[] {
  return "error" in limits
    ? [`Flow limits not read: ${limits.error}`]
    : flowLimitLines(limits.report, limits.mode);
}

function exitOf(limits: LimitsView): number {
  if (limits.mode === "audit") {
    return 0;
  }
  const refused = "error" in limits || limits.report.atLimit;
  return refused ? FAILED : 0;
}

function jsonLimitsOf(limits: LimitsView) {
  return "error" in limits
    ? { mode: limits.mode, error: limits.error }
    : { mode: limits.mode, ...limits.report };
}

const UNRECORDED_NOTE =
  "Factory budget not recorded: this run appended no guard.audit or guard.pass event. Run it with --record to record the audit window's warnings and passes.";

type BudgetView = FactoryBudget & { readonly unrecorded: boolean };

function render(
  lane: string,
  ready: readonly ReadyItem[],
  limits: LimitsView,
  budget: BudgetView | undefined,
  json: boolean,
): string {
  if (json) {
    const factoryBudget = budget && { ...budget, kept: undefined };
    return `${JSON.stringify({ lane, ready, flowLimits: jsonLimitsOf(limits), factoryBudget })}\n`;
  }
  const items =
    ready.length === 0
      ? [`No ready items in lane ${lane}.`]
      : ready.map(
          (item) =>
            `#${item.number} priority ${item.priority} unblocks ${item.unblocks} since ${item.createdAt ?? "unknown"}`,
        );
  const budgetLines = budget
    ? [
        factoryBudgetLine(budget),
        ...(budget.unrecorded ? [UNRECORDED_NOTE] : []),
      ]
    : [];
  return `${[...items, ...budgetLines, ...limitLinesOf(limits)].join("\n")}\n`;
}

async function lanesReadyRun(context: CommandContext): Promise<number> {
  const lane = laneOperand(context);
  const root = await context.deps.root();
  const issues = await openIssues(context, root);
  const graph = graphOf(issues);
  const priorities = await bdPriorities(context.deps.runner, root);
  const ranking = await rankingOf(context);
  const ready = lanesReady(lane, {
    issues,
    edges: graph.edges,
    priorities,
    ranking,
    products: productsOf(graph),
  });
  const critical = criticalProductsOf(graph);
  const ordered =
    ready.length < 2 || critical.size === 0
      ? ready
      : await criticalFirstFor(
          context,
          root,
          ready,
          new Map(issues.map((issue) => [issue.number, issue.labels])),
          critical,
        );
  const record = context.options["record"] === true;
  const budget = await factoryBudgetFor(context, root, {
    issues,
    ready: ordered,
    record,
  });
  const limits = limitsViewOf(await flowLimitsOutcome(context));
  const kept = budget?.kept ?? ordered;
  const view = budget && {
    ...budget,
    unrecorded: budget.mode === "audit" && !record,
  };
  context.deps.stdout(render(lane, kept, limits, view, context.json));
  return exitOf(limits);
}

async function guarded(
  context: CommandContext,
  action: () => Promise<number>,
): Promise<number> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof QueueError)) {
      throw error;
    }
    const { json, deps } = context;
    deps.stderr(
      `${json ? `${JSON.stringify({ error: error.message })}\n` : ""}${error.message}\n`,
    );
    return FAILED;
  }
}

export const lanesReadyCommand = {
  summary:
    "Lists a lane's ready items: open, in the lane, unassigned, with no open dependency, in bd priority, unblock count, then age order; by computed class, score, unblock count, then age once the repository has a product ranking. Then reports the flow limits, each figure under, at or over its limit, with the unblocking advice at a limit; audit never refuses. With the lane-factory-budget and lane-critical-path-order flags on, a ready critical-path product ticket is listed before the factory tickets ahead of it, except a bug labelled tier:0. With lane-factory-budget on, it reports the factory tickets over the factory share limit, which audit keeps listed and only enforce drops. Records the factory budget's audit events only with --record.",
  operand: "lane",
  options: { record: "boolean" },
  run: (context: CommandContext) =>
    guarded(context, () => lanesReadyRun(context)),
} satisfies Omit<Command, "help">;
