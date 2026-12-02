// The merged-change rows of the token cost figures (#1019): each merged pull request in the window
// with its all-in dollars and tokens (the writer cost attribution, #1008), its time from the first
// writer launch to merge, and its wait from opening to merge (the open-PR span of the GitHub waits).

import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { round, summaryOf, tokenPricesOf } from "./cost-waiting-support.js";
import {
  type CostWaitingOptions,
  type MergedChangeFigure,
  type MergedChanges,
} from "./cost-waiting-types.js";
import { linkedAgents } from "./writer-join.js";
import {
  type MergedChangeDollars,
  type WriterDollars,
  writerDollarsIn,
} from "./writer-attribution.js";

/** A merged change's all-in parts: its writer, its reviewer and its share of the shared spend. */
export function allInOf(
  change: MergedChangeDollars,
  all: WriterDollars,
): number {
  const shared =
    (all.shared.judge + all.shared.orchestrate) / all.changes.length;
  return (change.writer ?? 0) + change.reviewer + shared;
}

/** The earliest time of each key the events name: the first occurrence a per-key scan would find. */
interface FirstTimes {
  merged: Map<number, number>;
  opened: Map<number, number>;
  launched: Map<string, number>;
}

function keepEarliest<K>(
  index: Map<K, number>,
  key: K | undefined,
  at: number,
): void {
  if (key === undefined) {
    return;
  }
  const seen = index.get(key);
  if (seen === undefined || at < seen) {
    index.set(key, at);
  }
}

/** Each pull request's first merge and first opening, and each agent's first launch, in one pass. */
function firstTimesOf(events: LedgerEvent[]): FirstTimes {
  const first: FirstTimes = {
    merged: new Map(),
    opened: new Map(),
    launched: new Map(),
  };
  for (const e of events) {
    if (e.kind === "pr.merged") {
      keepEarliest(first.merged, e.number, Date.parse(e.occurredAt));
    } else if (e.kind === "pr.opened") {
      keepEarliest(first.opened, e.number, Date.parse(e.occurredAt));
    } else if (e.kind === "session.launch") {
      keepEarliest(first.launched, e.agent, Date.parse(e.occurredAt));
    }
  }
  return first;
}

/** One merged change's row: its all-in dollars and tokens, and its seconds from launch and from opening to merge. */
function changeRow(
  first: FirstTimes,
  change: MergedChangeDollars,
  dollars: WriterDollars,
  tokens: WriterDollars,
  link: { agent: string | undefined; sharedUnpriced: boolean },
): MergedChangeFigure {
  const { agent, sharedUnpriced } = link;
  const number = change.number;
  const joined = change.writer !== undefined;
  const tokenChange = tokens.changes.find((c) => c.number === number);
  const mergedAt = first.merged.get(number);
  const openedAt = first.opened.get(number);
  const launchedAt =
    agent === undefined ? undefined : first.launched.get(agent);
  return {
    number,
    joined,
    dollars:
      joined && change.unpriced.length === 0 && !sharedUnpriced
        ? round(allInOf(change, dollars))
        : null,
    tokens:
      joined && tokenChange !== undefined
        ? round(allInOf(tokenChange, tokens))
        : null,
    launchToMergeSeconds:
      joined && launchedAt !== undefined && mergedAt !== undefined
        ? (mergedAt - launchedAt) / 1000
        : null,
    waitSeconds:
      mergedAt !== undefined && openedAt !== undefined
        ? (mergedAt - openedAt) / 1000
        : null,
  };
}

/** The merged changes in the window, with their summaries once the joined count reaches the minimum. */
export function mergedChangesIn(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingOptions,
): MergedChanges {
  const dollars = writerDollarsIn(events, window, options.prices);
  const tokens = writerDollarsIn(events, window, tokenPricesOf(events));
  const linked = linkedAgents(events);
  const first = firstTimesOf(events);
  const sharedModels = [
    ...dollars.shared.judgeUnpriced,
    ...dollars.shared.orchestrateUnpriced,
  ];
  const changes = dollars.changes.map((change) =>
    changeRow(first, change, dollars, tokens, {
      agent: linked.get(change.number),
      sharedUnpriced: sharedModels.length > 0,
    }),
  );
  const joined = changes.filter((c) => c.joined);
  const models = [
    ...new Set([
      ...dollars.changes
        .filter((c) => c.writer !== undefined)
        .flatMap((c) => c.unpriced),
      ...sharedModels,
    ]),
  ].sort();
  if (models.length > 0) {
    return {
      changes,
      status: "insufficient prices",
      joined: joined.length,
      needed: options.minimum,
      models,
    };
  }
  const measured = joined.length >= options.minimum;
  return {
    changes,
    status: measured ? "measured" : "insufficient",
    joined: joined.length,
    needed: options.minimum,
    ...(measured
      ? {
          dollars: summaryOf(joined.map((c) => c.dollars ?? 0)),
          tokens: summaryOf(joined.map((c) => c.tokens ?? 0)),
        }
      : {}),
  };
}
