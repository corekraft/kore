import { describe, expect, it, vi } from "vitest";
import * as active from "./active.js";
import * as graph from "./graph.js";
import * as graphGh from "./graph-gh.js";
import * as graphMeasure from "./graph-measure.js";
import * as graphRules from "./graph-rules/index.js";
import * as next from "./next.js";
import * as parser from "./parser.js";
import * as ranking from "./ranking.js";
import * as store from "./store.js";
import * as tick from "./tick.js";
import * as plan from "./index.js";

// The barrel re-exports; each module it names is an automock, so this spec runs none of them.
vi.mock("./active.js");
vi.mock("./graph.js");
vi.mock("./graph-gh.js");
vi.mock("./graph-measure.js");
vi.mock("./graph-rules/index.js");
vi.mock("./next.js");
vi.mock("./parser.js");
vi.mock("./ranking.js");
vi.mock("./store.js");
vi.mock("./tick.js");

/** Every name the barrel exports at runtime, sorted: a new export is a deliberate change to this list. */
const PUBLIC_NAMES = [
  "GraphBuildError",
  "GraphMeasureError",
  "GraphReadError",
  "RANKING_ITEM_MARKER",
  "RANKING_PATH",
  "RANKING_RECORD_COMMAND",
  "RankingAskError",
  "RankingError",
  "RankingRecordError",
  "ResumeError",
  "activePlans",
  "applyReply",
  "askRanking",
  "buildWorkGraph",
  "capabilityRank",
  "checkGraph",
  "compareMeasures",
  "criticalPathOf",
  "findRankingItem",
  "gateOf",
  "isRefusalComment",
  "listItemSpans",
  "listItems",
  "longestChain",
  "measureOf",
  "nextBlocks",
  "nextStep",
  "openCounts",
  "openItems",
  "ownerReplyTo",
  "parseMeasureRecord",
  "parseRanking",
  "planActive",
  "planNext",
  "planStatus",
  "planTick",
  "prefillRanking",
  "productRank",
  "rankingCoverage",
  "rankingCoverageFindings",
  "rankingText",
  "readActivePlans",
  "readGraphIssues",
  "readPlans",
  "readRanking",
  "readResume",
  "refusalBodyOf",
  "refusalMarkerOf",
  "singleProductRank",
  "spawnEnvError",
  "upcomingSteps",
  "writeResume",
];

describe("plan barrel", () => {
  it("exposes exactly the public names, and no internal helper", () => {
    expect(Object.keys(plan).sort()).toEqual(PUBLIC_NAMES);
  });

  it("re-exports the ranking loader and its rank readers the ranking module defines", () => {
    expect(plan.RANKING_PATH).toBe(ranking.RANKING_PATH);
    expect(plan.RankingError).toBe(ranking.RankingError);
    expect(plan.parseRanking).toBe(ranking.parseRanking);
    expect(plan.readRanking).toBe(ranking.readRanking);
    expect(plan.productRank).toBe(ranking.productRank);
    expect(plan.capabilityRank).toBe(ranking.capabilityRank);
  });

  it("re-exports the same commands and readers each module defines", () => {
    expect(plan.planActive).toBe(active.planActive);
    expect(plan.readActivePlans).toBe(active.readActivePlans);
    expect(plan.planNext).toBe(next.planNext);
    expect(plan.planTick).toBe(tick.planTick);
    expect(plan.readPlans).toBe(store.readPlans);
    expect(plan.buildWorkGraph).toBe(graph.buildWorkGraph);
    expect(plan.readGraphIssues).toBe(graphGh.readGraphIssues);
    expect(plan.GraphReadError).toBe(graphGh.GraphReadError);
    expect(plan.GraphBuildError).toBe(graph.GraphBuildError);
    expect(plan.checkGraph).toBe(graphRules.checkGraph);
    expect(plan.criticalPathOf).toBe(graphRules.criticalPathOf);
    expect(plan.measureOf).toBe(graphMeasure.measureOf);
    expect(plan.gateOf).toBe(graphMeasure.gateOf);
    expect(plan.compareMeasures).toBe(graphMeasure.compareMeasures);
    expect(plan.parseMeasureRecord).toBe(graphMeasure.parseMeasureRecord);
    expect(plan.GraphMeasureError).toBe(graphMeasure.GraphMeasureError);
  });

  it("re-exports the parser helpers unchanged", () => {
    expect(plan.activePlans).toBe(parser.activePlans);
    expect(plan.listItemSpans).toBe(parser.listItemSpans);
    expect(plan.listItems).toBe(parser.listItems);
    expect(plan.nextBlocks).toBe(parser.nextBlocks);
    expect(plan.nextStep).toBe(parser.nextStep);
    expect(plan.openCounts).toBe(parser.openCounts);
    expect(plan.openItems).toBe(parser.openItems);
    expect(plan.planStatus).toBe(parser.planStatus);
    expect(plan.upcomingSteps).toBe(parser.upcomingSteps);
  });
});
