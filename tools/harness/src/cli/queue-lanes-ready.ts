// `queue lanes-ready <lane>`: the lane's ready items, in queue order. Reads GitHub's open
// issues and their blocked-by links, bd's priorities and the product ranking; writes nothing.
import {
  GraphBuildError,
  GraphReadError,
  RankingError,
  buildWorkGraph,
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
      "Missing lane. Run `harness queue lanes-ready <lane>`, such as `harness queue lanes-ready plan18-graph`.",
    );
  }
  return operand;
}

/** Every open issue, with each blocker the reader followed; a read that failed is named with its fix. */
export async function openIssues(
  context: CommandContext,
  root: string,
): Promise<IssueInput[]> {
  const repo = await repoName(context, root);
  try {
    return await readGraphIssues(context.deps.runner, repo, { kind: "open" });
  } catch (error) {
    if (error instanceof GraphReadError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

/** The work graph the planner builds from the issues; one it cannot build is named with its fix. */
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

/** Each graph issue's product slug; an issue with no product label is left out. */
export function productsOf(graph: WorkGraph): ReadonlyMap<number, string> {
  const products = new Map<number, string>();
  for (const node of graph.nodes.values()) {
    if (node.product !== undefined) {
      products.set(node.number, node.product);
    }
  }
  return products;
}

/** The product ranking, or null when the repository has none yet; an invalid file is named with its fix. */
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

/** The flow limits as the command holds them: each figure's position in the mode, or the read that failed. */
type LimitsView =
  | { mode: LimitMode; report: FlowLimitReport }
  | { mode: LimitMode; error: string };

function limitsViewOf(outcome: FlowLimitsOutcome): LimitsView {
  return "error" in outcome
    ? outcome
    : { mode: outcome.mode, report: flowLimitRows(outcome.limits) };
}

/** The limit section as printed: the figures in their mode, or the line that they could not be read. */
function limitLinesOf(limits: LimitsView): string[] {
  return "error" in limits
    ? [`Flow limits not read: ${limits.error}`]
    : flowLimitLines(limits.report, limits.mode);
}

/** Audit reports and exits as before; enforce refuses at a limit, or when a limit cannot be read (fail closed). */
function exitOf(limits: LimitsView): number {
  if (limits.mode === "audit") {
    return 0;
  }
  const refused = "error" in limits || limits.report.atLimit;
  return refused ? FAILED : 0;
}

/** The flow limits in the JSON output: the mode, then each figure and whether a limit is at or over, or the error. */
function jsonLimitsOf(limits: LimitsView) {
  return "error" in limits
    ? { mode: limits.mode, error: limits.error }
    : { mode: limits.mode, ...limits.report };
}

function render(
  lane: string,
  ready: readonly ReadyItem[],
  limits: LimitsView,
  json: boolean,
): string {
  if (json) {
    return `${JSON.stringify({ lane, ready, flowLimits: jsonLimitsOf(limits) })}\n`;
  }
  const items =
    ready.length === 0
      ? [`No ready items in lane ${lane}.`]
      : ready.map(
          (item) =>
            `#${item.number} priority ${item.priority} unblocks ${item.unblocks} since ${item.createdAt ?? "unknown"}`,
        );
  return `${[...items, ...limitLinesOf(limits)].join("\n")}\n`;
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
  const limits = limitsViewOf(await flowLimitsOutcome(context));
  context.deps.stdout(render(lane, ready, limits, context.json));
  return exitOf(limits);
}

/** Runs an action, which returns its exit code; a reported error becomes its message and a non-zero exit. */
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
    "Lists a lane's ready items: open, in the lane, unassigned, with no open dependency, in bd priority, unblock count, then age order; by computed class, score, unblock count, then age once the repository has a product ranking. Then reports the flow limits, each figure under, at or over its limit, with the unblocking advice at a limit; audit never refuses.",
  operand: "lane",
  run: (context: CommandContext) =>
    guarded(context, () => lanesReadyRun(context)),
} satisfies Omit<Command, "help">;
