import type { LedgerEvent } from "../ledger/index.js";
import {
  costWaitingFor,
  type CostWaiting,
  type CostWaitingFor,
} from "./cost-waiting-for.js";
import {
  mergedChangeLeadTime,
  type LeadTimePerMergedChange,
} from "./merged-lead-time.js";
import {
  mergedChangeSendBacks,
  type SendBacksPerMergedChange,
} from "./merged-send-backs.js";
import {
  mergedChangeStageTokens,
  tokensByStage,
  type StageTokens,
  type TokensByStagePerMergedChange,
} from "./merged-stage-tokens.js";
import {
  judgmentContexts,
  mergedChangeTokens,
  type JudgmentContexts,
  type TokensPerMergedChange,
} from "./merged-tokens.js";
import { writerFiguresIn, type WriterFigures } from "./writer-figures.js";
import {
  compactionCount,
  handoverCount,
  mainSessionFigures,
  mainSessionSetups,
  type CompactionCount,
  type HandoverCount,
  type MainSessionFigures,
  type MainSessionSetups,
  type Span,
} from "./main-session.js";

export interface ReportSettings extends CostWaitingFor {
  compactionCap?: number | undefined;
}

export interface MergedChangeFigures {
  tokensPerMergedChange: TokensPerMergedChange;
  sendBacksPerMergedChange: SendBacksPerMergedChange;
  leadTimePerMergedChange: LeadTimePerMergedChange;
  tokensByStage: StageTokens;
  tokensByStagePerMergedChange: TokensByStagePerMergedChange;
  writerCost: WriterFigures["writerCost"];
  writerArms: WriterFigures["writerArms"];
  sendBackTiers: WriterFigures["sendBackTiers"];
  sendBackTiersSplit?: WriterFigures["sendBackTiersSplit"];
  reviewRounds: WriterFigures["reviewRounds"];
  reviewRoundsSplit?: WriterFigures["reviewRoundsSplit"];
  violationsByRule: WriterFigures["violationsByRule"];
  violationsByRuleSplit?: WriterFigures["violationsByRuleSplit"];
  breakEven: WriterFigures["breakEven"];
  breakEvenSplit?: WriterFigures["breakEvenSplit"];
  mainSession: MainSessionFigures;
  handovers: HandoverCount;
  compactions: CompactionCount;
  mainSessionSetups: MainSessionSetups;
  judgmentContexts: JudgmentContexts;
  costWaiting: CostWaiting;
}

export function mergedChangeFigures(
  events: LedgerEvent[],
  window: Span,
  options: {
    asOf: Date;
    windowEffort?: string;
    splitAt?: Date;
  } & ReportSettings,
): MergedChangeFigures {
  return {
    costWaiting: costWaitingFor(events, window, options),
    tokensPerMergedChange: mergedChangeTokens(events, window, options),
    sendBacksPerMergedChange: mergedChangeSendBacks(events, window, options),
    leadTimePerMergedChange: mergedChangeLeadTime(events, window, options),
    tokensByStage: tokensByStage(events, window),
    tokensByStagePerMergedChange: mergedChangeStageTokens(
      events,
      window,
      options,
    ),
    ...writerFiguresIn(events, window, options),
    mainSession: mainSessionFigures(events, window, options.cost),
    handovers: handoverCount(events, window, options.cost),
    compactions: compactionCount(events, window),
    mainSessionSetups: mainSessionSetups(events, window, options.compactionCap),
    judgmentContexts: judgmentContexts(events, window),
  };
}
