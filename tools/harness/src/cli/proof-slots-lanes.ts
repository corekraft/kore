// Each open issue's place in its lane's lanes-ready order, for `proof slots` (plan 18, Step 3). Pure: the caller passes the issues, graph, priorities and ranking in.
import { laneOf } from "../lanes/index.js";
import type { IssueInput, Ranking, WorkGraph } from "../plan/index.js";
import { lanesReady } from "../queue/index.js";
import { productsOf } from "./queue-lanes-ready.js";

/** Each issue lanes-ready lists in its own lane, at its index there; an issue that is not ready has none. */
export function positionsOf(
  issues: readonly IssueInput[],
  graph: WorkGraph,
  priorities: ReadonlyMap<number, number>,
  ranking: Ranking | null,
): Map<number, number> {
  const input = {
    issues,
    edges: graph.edges,
    priorities,
    ranking,
    products: productsOf(graph),
  };
  const lanes = new Set(
    issues.flatMap((issue) => {
      const lane = laneOf(issue.number, issue.labels);
      return lane === undefined ? [] : [lane];
    }),
  );
  const positions = new Map<number, number>();
  for (const lane of lanes) {
    lanesReady(lane, input).forEach((item, index) => {
      positions.set(item.number, index);
    });
  }
  return positions;
}
