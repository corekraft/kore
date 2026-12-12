export const KEYS = [
  "version",
  "asOf",
  "scope",
  "ideas",
  "minCompletedIdeas",
  "stages",
  "leadTime",
  "metrics",
  "rework",
  "friction",
  "retroProposalsDropped",
  "qualifierWarnings",
  "sendBackCategories",
  "bottleneck",
  "bottleneckNote",
  "unmappedEvents",
  "attribution",
  "guardBlocks",
  "guardBlocksByRule",
  "outcomes",
  "hostPressure",
  "ownerQuestions",
  "advisorQuality",
  "ownerRoutes",
  "waitingOnPerson",
  "evidenceAudit",
  "reviewMisses",
  "reviewHandoff",
  "reReviews",
  "costWaiting",
  "tokensPerMergedChange",
  "sendBacksPerMergedChange",
  "leadTimePerMergedChange",
  "tokensByStage",
  "tokensByStagePerMergedChange",
  "writerCost",
  "writerArms",
  "sendBackTiers",
  "reviewRounds",
  "violationsByRule",
  "breakEven",
  "mainSession",
  "handovers",
  "compactions",
  "mainSessionSetups",
  "judgmentContexts",
  "tierShares",
  "unstampedSpawns",
  "finishDetection",
  "stalledPanes",
  "terminal",
  "proofActivation",
  "skippedLines",
];

const SPLIT_AFTER: Record<string, string> = {
  sendBackTiers: "sendBackTiersSplit",
  reviewRounds: "reviewRoundsSplit",
  violationsByRule: "violationsByRuleSplit",
  breakEven: "breakEvenSplit",
};

export const SPLIT_KEYS = KEYS.flatMap((key) => {
  const split = SPLIT_AFTER[key];
  return split === undefined ? [key] : [key, split];
});

export const SPLIT_SIDE_KEYS = ["at", "before", "after"];

export const REVIEW_ROUNDS_KEYS = ["tiers", "unlinked"];

export const REVIEW_ROUNDS_TIER_KEYS = [
  "mergedChanges",
  "failedReviewRounds",
  "failedReviewRoundsPerMergedChange",
  "rework",
  "reworkPerMergedChange",
  "reviewedChanges",
  "reviewCoverage",
];

export const REVIEW_ROUNDS_UNLINKED_KEYS = [
  "mergedChanges",
  "failedReviewRounds",
  "reviewedChanges",
  "reviewCoverage",
];

export const VIOLATIONS_KEYS = ["tiers", "unlinked"];

export const VIOLATIONS_ROW_KEYS = [
  "failedVerdicts",
  "unlabelled",
  "citations",
  "rules",
];

export const BREAK_EVEN_INSUFFICIENT_KEYS = [
  "status",
  "needed",
  "haiku",
  "sonnet",
];

export const ORCHESTRATE_KEYS = [
  "weightedTokens",
  "model",
  "basis",
  "recordedModels",
  "assumedTokens",
  "dollars",
  "dollarsPerMergedChange",
];

export const FINISH_DETECTION_KEYS = [
  "windowSeconds",
  "results",
  "detected",
  "undetected",
  "neverNoticed",
  "late",
  "medianLagSeconds",
  "lagMinutes",
];

export const LAG_MINUTES_KEYS = ["samples", "median", "p90"];

export const STALLED_PANES_KEYS = [
  "silenceSeconds",
  "recorded",
  "silentSessions",
  "backgroundExcluded",
  "questionExcluded",
];

export const WRITING_KEYS = [
  "attributed",
  "noIdea",
  "noPullRequest",
  "unjoinable",
  "share",
];

export const WRITING_BUCKET_KEYS = ["sessions", "tokens", "dollars"];

export const WRITING_SHARE_KEYS = ["status", "share", "sessions"];

export const SEND_BACK_COUNT_KEYS = [
  "byCategory",
  "legacy",
  "uncategorised",
  "otherThreshold",
  "categorised",
  "otherShare",
  "minCategorised",
  "otherReading",
  "otherOverThreshold",
];

export const COST_WAITING_KEYS = [
  "agents",
  "ideas",
  "writing",
  "mergedChanges",
  "ceilingShares",
];

export const CEILING_SHARES_KEYS = [
  "ceiling",
  "agents",
  "mergedChanges",
  "ideas",
];

export const SHARE_LEVEL_KEYS = ["label", "units", "needed", "status"];

export const AGENT_SHARE_LEVEL_KEYS = [...SHARE_LEVEL_KEYS, "days", "rows"];

export const UNIT_SHARE_LEVEL_KEYS = [...SHARE_LEVEL_KEYS, "rows"];
