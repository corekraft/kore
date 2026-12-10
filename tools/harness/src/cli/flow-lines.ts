import { HANDOVER_REASONS } from "../ledger/index.js";
import { evidenceAuditLine } from "./flow-lines-evidence.js";
import { setupLines } from "./flow-lines-setups.js";
import { writerArmLines } from "./flow-lines-writer-arms.js";
import {
  changes,
  writerDollarsLines,
  writerTierLines,
} from "./flow-lines-writer-cost.js";

export {
  writerDollarsLines,
  writerTierLines,
} from "./flow-lines-writer-cost.js";
import type { CostMetric, FlowReport, MergedSessions } from "../flow/index.js";

export function handoverLine(handovers: FlowReport["handovers"]): string {
  if (handovers.status === "insufficient") {
    return `Handovers from the main session: insufficient, ${handovers.reason}`;
  }
  const byReason = HANDOVER_REASONS.map(
    (reason) => `${reason} ${handovers.byReason[reason]}`,
  ).join(", ");
  return `Handovers from the main session: ${handovers.handovers} (${byReason})`;
}

export function compactionLine(compactions: FlowReport["compactions"]): string {
  if (compactions.status === "insufficient") {
    return `Compactions: insufficient, ${compactions.reason}`;
  }
  const perSession = Object.entries(compactions.perSession)
    .map(([session, count]) => `${session} ${count}`)
    .join(", ");
  return `Compactions: ${compactions.compactions} over ${compactions.sessions} session(s) (${perSession})`;
}

export function metricLine(
  label: string,
  metric: CostMetric,
  trailing: number,
) {
  if (metric.status === "insufficient history") {
    return `${label}: insufficient history, ${metric.closedIdeas} of ${metric.needed} closed ideas`;
  }
  const average = Math.round(metric.trailingAverage * 100) / 100;
  return `${label}: ${metric.currentIdea} ${metric.current}, average of the ${trailing} ideas before it ${average}${metric.worsened ? " (worsened)" : ""}`;
}

const REWORK_LABELS = {
  escalationsPerIdea: "Escalations per idea",
  sendBacksPerIdea: "Send-backs per idea",
  frictionPerIdea: "Friction events per idea",
} as const;

export const reworkLines = (rework: FlowReport["rework"]) =>
  Object.entries(REWORK_LABELS).map(([key, label]) =>
    metricLine(
      label,
      rework[key as keyof typeof REWORK_LABELS],
      rework.trailingIdeas,
    ),
  );

export { sendBackCategoryLines } from "./flow-lines-send-back.js";
export { costWaitingLines } from "./flow-lines-cost-waiting.js";
export { finishLines } from "./flow-lines-finish.js";
export { reviewHandoffLines } from "./flow-lines-review-handoff.js";
export { reReviewLines } from "./flow-lines-re-review.js";
export { leadLines, seconds } from "./flow-lines-lead.js";
export { writerTierReportLines } from "./flow-lines-tiers.js";

export function questionLines(q: FlowReport["ownerQuestions"]): string[] {
  if (q.perMerged === null) {
    return [
      `Owner questions: ${q.questions} with no merged change in this range`,
    ];
  }
  const average =
    q.trailingAverage === null
      ? "no merged change in the trailing days"
      : `average ${q.trailingAverage} over the trailing ${q.trailingDays} days`;
  return [
    `Owner questions per merged change: ${q.perMerged} (${q.questions} questions over ${q.merged} merged changes); ${average}${q.worsened ? " (worsened)" : ""}`,
  ];
}

export function advisorLines(a: FlowReport["advisorQuality"]): string[] {
  if (a.perMade === null) {
    return [
      `Advisor decisions overturned: ${a.overturned} of ${a.made} made; none made in this range`,
    ];
  }
  return [
    `Advisor decisions overturned: ${a.perMade} (${a.overturned} of ${a.made} made), refuting above ${a.refutingShare}${a.refuted ? " (refuted)" : ""}`,
  ];
}

export function routeLines(r: FlowReport["ownerRoutes"]): string[] {
  const signals = Object.entries(r.bySignal)
    .map(([signal, count]) => `${signal} ${count}`)
    .join(", ");
  return [
    `Owner-routed questions: ${r.owner} (advisor-routed ${r.advisor}); by signal: ${signals}`,
  ];
}

export function advisorFigureLines(report: FlowReport): string[] {
  return [
    ...advisorLines(report.advisorQuality),
    evidenceAuditLine(report.evidenceAudit),
    ...routeLines(report.ownerRoutes),
    ...waitLines(report.waitingOnPerson),
    handoverLine(report.handovers),
    compactionLine(report.compactions),
    ...setupLines(report.mainSessionSetups),
  ];
}

export function waitLines(w: FlowReport["waitingOnPerson"]): string[] {
  if (w.questions === 0) {
    return ["Waiting on a person: no question asked in this range"];
  }
  return [
    `Waiting on a person: ${w.waitingSeconds}s over ${w.questions} question(s), ${w.answered} answered, ${w.unanswered} not; ${w.perQuestionSeconds}s per question`,
  ];
}

const ratePercent = (rate: number | null) =>
  rate === null ? "n/a" : `${Math.round(rate * 100)}%`;

export function reviewMissLines(m: FlowReport["reviewMisses"]): string[] {
  return ratioLines(m);
}

function ratioLines(m: FlowReport["reviewMisses"]): string[] {
  const left =
    m.unrecorded === 0
      ? ""
      : `; ${m.unrecorded} from before the verdict was recorded left out`;
  const passed = "Passed reviews later sent back for a rule break";
  if (m.reviews === 0) {
    return [
      `${passed}: no recorded reviews in this range${left}`,
      "Reviews that found a violation: no recorded reviews in this range",
    ];
  }
  const average = (value: number | null) =>
    value === null
      ? "no reviews in the trailing days"
      : `trailing average ${ratePercent(value)} over the trailing ${m.trailingDays} days`;
  const { passedRuleBreak: p, foundViolation: f } = m;
  return [
    `${passed}: ${p.count} of ${m.reviews} reviews (${ratePercent(p.ratio)}), ${average(p.trailingAverage)}${p.worsened ? " (worsened)" : ""}${left}`,
    `Reviews that found a violation: ${f.count} of ${m.reviews} (${ratePercent(f.share)}), ${average(f.trailingAverage)}`,
  ];
}

export function frictionLine({
  total,
  sources,
  unknownKinds,
}: FlowReport["friction"]) {
  const ignored =
    unknownKinds === 0 ? "" : `; ${unknownKinds} unknown kind(s) ignored`;
  return total === 0
    ? `Friction: none${ignored}`
    : `Friction: ${total} (${sources.map((s) => `${s.source} ${s.events}`).join(", ")})${ignored}`;
}

export function sendBacksPerMergedChangeLine(
  s: FlowReport["sendBacksPerMergedChange"],
): string {
  const { current, trailingAverage, trailingDays } = s;
  const now =
    current.status === "ok"
      ? `${current.perMerged} (${current.sendBacks} send-backs over ${changes(current.merged)})`
      : `not read, ${changes(current.merged)} in this range (${current.needed} needed)`;
  const before =
    trailingAverage.status === "ok"
      ? `average ${trailingAverage.perMerged} over the trailing ${trailingDays} days`
      : `no average: ${changes(trailingAverage.merged)} in the trailing ${trailingDays} days (${trailingAverage.needed} needed)`;
  return `Send-backs per merged change: ${now}; ${before}`;
}

export function leadTimePerMergedChangeLine(
  l: FlowReport["leadTimePerMergedChange"],
): string {
  const { current, trailingAverage, trailingDays } = l;
  const measured = (f: { merged: number; measured: number }) =>
    `${f.measured} of ${changes(f.merged)} measured`;
  const now =
    current.status === "ok"
      ? `${current.medianSeconds}s median (${measured(current)})`
      : `not read, ${measured(current)} in this range (${current.needed} needed)`;
  const before =
    trailingAverage.status === "ok"
      ? `average ${trailingAverage.medianSeconds}s over the trailing ${trailingDays} days`
      : `no average: ${measured(trailingAverage)} in the trailing ${trailingDays} days (${trailingAverage.needed} needed)`;
  return `Lead time per merged change: ${now}; ${before}`;
}

export const perMergedChangeLines = (
  report: Pick<
    FlowReport,
    | "tokensPerMergedChange"
    | "sendBacksPerMergedChange"
    | "leadTimePerMergedChange"
    | "writerCost"
    | "writerArms"
  >,
): string[] => [
  tokensPerMergedChangeLine(report.tokensPerMergedChange),
  sendBacksPerMergedChangeLine(report.sendBacksPerMergedChange),
  leadTimePerMergedChangeLine(report.leadTimePerMergedChange),
  ...writerDollarsLines(report.writerCost),
  ...writerTierLines(report.writerCost),
  ...writerArmLines(report.writerArms),
];

export function tokensPerMergedChangeLine(
  t: FlowReport["tokensPerMergedChange"],
): string {
  const { current, trailingAverage, trailingDays } = t;
  const now =
    current.status === "ok"
      ? `${current.perMerged} (${current.tokens} tokens over ${changes(current.merged)})`
      : `not read, ${changes(current.merged)} in this range (${current.needed} needed)`;
  const before =
    trailingAverage.status === "ok"
      ? `average ${trailingAverage.perMerged} over the trailing ${trailingDays} days`
      : `no average: ${changes(trailingAverage.merged)} in the trailing ${trailingDays} days (${trailingAverage.needed} needed)`;
  return `Tokens per merged change: ${now}; ${before}`;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const perMergedSide = (
  perMerged: number | null,
  total: number,
  word: string,
  merged: number,
): string =>
  perMerged === null
    ? "no merged change"
    : `${perMerged} (${count(total, word)} over ${changes(merged)})`;

export function mergedSessionLines({
  at,
  before,
  after,
}: MergedSessions): string[] {
  return [
    `Sessions per merged change, split at ${at}: before ${perMergedSide(before.sessionsPerMerged, before.sessions, "session", before.merged)}, after ${perMergedSide(after.sessionsPerMerged, after.sessions, "session", after.merged)}`,
    `Agent-minutes per merged change, split at ${at}: before ${perMergedSide(before.agentMinutesPerMerged, before.agentMinutes, "minute", before.merged)}, after ${perMergedSide(after.agentMinutesPerMerged, after.agentMinutes, "minute", after.merged)}`,
  ];
}
