// The product lanes with ready work, for `lanes sync`'s next-lead line (plan 18 Step 6, #2234). It reads
// GitHub's open graph, bd's priorities and the product ranking the way `queue lanes-ready` reads them, then
// orders each product lane by its first ready item. Reads only; it writes nothing.
import { laneOf } from "../lanes/index.js";
import { buildWorkGraph, readRanking, type IssueInput } from "../plan/index.js";
import {
  lanesReady,
  readyOrder,
  topProductOf,
  type ReadyItem,
} from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { bdPriorities } from "./queue-bd.js";
import { productsOf } from "./queue-lanes-ready.js";

/** A product's lane is its `product-<slug>` label, the lane lanes sync places it in. */
export const PRODUCT_PREFIX = "product-";

export interface ReadyLanes {
  /** The open issues, as the graph reader returned them: the topic lanes are counted from these. */
  readonly issues: readonly IssueInput[];
  /** The product lanes with ready work, first to start first: each lane's first ready item, in the queue's order. */
  readonly lanes: readonly string[];
  /** The top cross-domain product's lane, when the repository ranks one. */
  readonly top?: string;
}

/** The product lanes of the open issues: each `product-<slug>` lane once, in no order. */
function productLanesOf(issues: readonly IssueInput[]): string[] {
  const lanes = new Set<string>();
  for (const issue of issues) {
    const lane = laneOf(issue.number, issue.labels);
    if (lane !== undefined && lane.startsWith(PRODUCT_PREFIX)) {
      lanes.add(lane);
    }
  }
  return [...lanes];
}

/**
 * The product lanes with ready work, ordered by each lane's first ready item; a lane with none is left out.
 * `issues` is the open graph the pass already read, so GitHub is not read again here.
 */
export async function readyLanesOf(
  context: CommandContext,
  root: string,
  issues: readonly IssueInput[],
): Promise<ReadyLanes> {
  const { deps } = context;
  const graph = buildWorkGraph(issues);
  const priorities = await bdPriorities(deps.runner, root);
  const ranking = await readRanking(deps);
  const order = readyOrder(ranking !== null);
  const heads: { lane: string; head: ReadyItem }[] = [];
  for (const lane of productLanesOf(issues)) {
    const [head] = lanesReady(lane, {
      issues,
      edges: graph.edges,
      priorities,
      ranking,
      products: productsOf(graph),
    });
    if (head !== undefined) {
      heads.push({ lane, head });
    }
  }
  const lanes = heads
    .sort((a, b) => order(a.head, b.head) || a.lane.localeCompare(b.lane))
    .map(({ lane }) => lane);
  const top = ranking === null ? undefined : topProductOf(ranking);
  return {
    issues,
    lanes,
    ...(top === undefined ? {} : { top: `${PRODUCT_PREFIX}${top}` }),
  };
}
