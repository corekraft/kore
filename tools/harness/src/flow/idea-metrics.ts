import type { LedgerEvent } from "../ledger/index.js";
import {
  DEFAULT_COST,
  costMetrics,
  type CostMetrics,
  type CostOptions,
} from "./cost.js";

export type { CostMetrics, CostOptions };
export { DEFAULT_HOST_DAYS, hostPressure } from "./host-pressure.js";
export type { HostPressure } from "./host-pressure.js";
export { questionFigures, type QuestionFigures } from "./question-figures.js";
export { DEFAULT_QUESTION_DAYS, ownerQuestions } from "./owner-questions.js";
export type { OwnerQuestions } from "./owner-questions.js";
export { DEFAULT_REVIEW_DAYS, reviewMisses } from "./review-misses.js";
export type { ReviewMisses } from "./review-misses.js";
export { mergedChangeFigures, type ReportSettings } from "./merged-figures.js";
export type { MergedChangeFigures } from "./merged-figures.js";
export { tierShares } from "./tier-share.js";
export { guardBlocks, outcomes } from "./outcomes.js";
export { COST_KINDS, measureAttribution } from "./attribution-measure.js";
export type { GuardBlocks, Outcomes } from "./outcomes.js";
export {
  guardBlocksByRule,
  type GuardBlocksByRule,
} from "./guard-blocks-by-rule.js";
export type { Attribution } from "./attribution-measure.js";
export { unstampedSpawns } from "./unstamped-spawns.js";
export type { UnstampedSpawns } from "./unstamped-spawns.js";
export { finishDetection } from "./finish-detection.js";
export type { FinishDetection } from "./finish-detection.js";
export { stalledPanes, type StalledPanes } from "./stalled-panes.js";
import {
  categoryReport,
  type SendBackCategoryReport,
} from "./send-back-categories.js";
import {
  friction,
  qualifierWarnings,
  reworkMetrics,
  type Friction,
  type QualifierWarnings,
  type ReworkMetrics,
} from "./friction.js";
import { retroProposalsDropped } from "./retro-dropped.js";
import { firstClosed, leadTime, type LeadTime } from "./lead-time.js";
import type { Span } from "./scope.js";

export { firstClosed, leadTime, type LeadTime };

/** Lead time and the cost metrics of the covered ideas, as the report names them. */
export function ideaMetrics(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  cost: Partial<CostOptions> = {},
): { leadTime: LeadTime; metrics: CostMetrics } {
  return {
    leadTime: leadTime(byIdea, window),
    metrics: costMetrics(byIdea, window, { ...DEFAULT_COST, ...cost }),
  };
}

/** Rework per closed idea, and friction by source, as the report names them. */
export interface FrictionMetrics {
  /** Escalations, send-backs and friction per closed idea. */
  rework: ReworkMetrics;
  /** Friction events in range by source. */
  friction: Friction;
  /** Retro proposals the per-retro cap dropped in range. */
  retroProposalsDropped: number;
  /** Qualifier warnings over ideas filed in range, so a check that only warns still has a figure (#866). */
  qualifierWarnings: QualifierWarnings;
  /** Judge send-backs by category, per PR head and per merged change. */
  sendBackCategories: SendBackCategoryReport;
}

export function frictionMetrics(
  named: LedgerEvent[],
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  cost: Partial<CostOptions> = {},
): FrictionMetrics {
  return {
    rework: reworkMetrics(byIdea, window, cost.trailingIdeas),
    friction: friction(named, window),
    retroProposalsDropped: retroProposalsDropped(named, window),
    qualifierWarnings: qualifierWarnings(named, window),
    sendBackCategories: categoryReport(
      named,
      byIdea,
      window,
      { ...DEFAULT_COST, ...cost }.minCategorisedSendBacks,
    ),
  };
}
