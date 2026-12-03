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

export const PRODUCT_PREFIX = "product-";

export interface ReadyLanes {
  readonly issues: readonly IssueInput[];
  readonly lanes: readonly string[];
  readonly top?: string;
}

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
