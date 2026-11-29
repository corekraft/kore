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
import { lanesReady, type ReadyItem } from "../queue/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { bdPriorities } from "./queue-bd.js";
import { QueueError } from "./queue-error.js";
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
async function openIssues(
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
function graphOf(issues: IssueInput[]): WorkGraph {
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
async function rankingOf(context: CommandContext): Promise<Ranking | null> {
  try {
    return await readRanking(context.deps);
  } catch (error) {
    if (error instanceof RankingError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

function render(lane: string, ready: readonly ReadyItem[], json: boolean) {
  if (json) {
    return `${JSON.stringify({ lane, ready })}\n`;
  }
  if (ready.length === 0) {
    return `No ready items in lane ${lane}.\n`;
  }
  const lines = ready.map(
    (item) =>
      `#${item.number} priority ${item.priority} unblocks ${item.unblocks} since ${item.createdAt ?? "unknown"}`,
  );
  return `${lines.join("\n")}\n`;
}

async function lanesReadyRun(context: CommandContext): Promise<void> {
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
  context.deps.stdout(render(lane, ready, context.json));
}

/** Runs an action, turning a reported error into its message and a non-zero exit. */
async function guarded(
  context: CommandContext,
  action: () => Promise<void>,
): Promise<number> {
  try {
    await action();
    return 0;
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
    "Lists a lane's ready items: open, in the lane, unassigned, with no open dependency, in bd priority, unblock count, then age order; by computed class, score, unblock count, then age once the repository has a product ranking.",
  operand: "lane",
  run: (context: CommandContext) =>
    guarded(context, () => lanesReadyRun(context)),
} satisfies Omit<Command, "help">;
