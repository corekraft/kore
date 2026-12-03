import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";
import { cumulativeOf, round } from "./cost-waiting-support.js";
import { addSpend, NO_SPEND, type WritingSpend } from "./writing-spend.js";
import type {
  AttributedShare,
  CostWaitingOptions,
  Writing,
  WritingBucket,
} from "./cost-waiting-types.js";
import { NO_IDEA, writerLinks, type WriterLink } from "./writer-link-ideas.js";

export interface WritingIn {
  byIdea: Map<string, WritingSpend>;
  figure: Writing;
}

function bucketOf(sessions: number, spend: WritingSpend): WritingBucket {
  const unpriced = spend.unpriced.length > 0;
  return {
    sessions,
    tokens: spend.tokens,
    dollars: unpriced ? null : round(spend.dollars),
    ...(unpriced ? { unpricedModels: spend.unpriced } : {}),
  };
}

function writerNames(events: LedgerEvent[]): Set<string> {
  return new Set(
    events
      .filter((e) => e.kind === "session.launch" && e.role === "writer")
      .map((e) => e.agent)
      .filter((agent): agent is string => agent !== undefined),
  );
}

function readingsBy(
  events: LedgerEvent[],
  names: Set<string>,
): Map<string, LedgerEvent[]> {
  const readings = new Map<string, LedgerEvent[]>();
  for (const e of events) {
    if (
      e.kind === "token.split" &&
      e.agent !== undefined &&
      names.has(e.agent)
    ) {
      const list = readings.get(e.agent);
      if (list) {
        list.push(e);
      } else {
        readings.set(e.agent, [e]);
      }
    }
  }
  return readings;
}

function unjoinableIn(events: LedgerEvent[], window: Span): number {
  const linked = new Set(
    events.filter((e) => e.kind === "pr.linked").map((e) => e.number),
  );
  return new Set(
    events
      .filter(
        (e) =>
          e.kind === "pr.opened" &&
          e.number !== undefined &&
          inWindow(window, time(e)) &&
          !linked.has(e.number),
      )
      .map((e) => e.number),
  ).size;
}

function shareOf(
  attributed: number,
  all: { sessions: number; tokens: number },
  minimum: number,
): AttributedShare {
  if (all.sessions < minimum || all.tokens === 0) {
    return { status: "insufficient", sessions: all.sessions, needed: minimum };
  }
  return {
    status: "measured",
    share: round(attributed / all.tokens),
    sessions: all.sessions,
  };
}

function bucketFor<B>(
  buckets: { attributed: B; noIdea: B; noPullRequest: B },
  stamped: boolean,
  link: WriterLink | undefined,
): B {
  if (stamped || link?.idea !== undefined) {
    return buckets.attributed;
  }
  return link === undefined ? buckets.noPullRequest : buckets.noIdea;
}

export function writingIn(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingOptions,
): WritingIn {
  const readings = readingsBy(events, writerNames(events));
  const links = writerLinks(events);
  const byIdea = new Map<string, WritingSpend>();
  const buckets = {
    attributed: { sessions: 0, spend: NO_SPEND },
    noIdea: { sessions: 0, spend: NO_SPEND },
    noPullRequest: { sessions: 0, spend: NO_SPEND },
  };
  for (const [name, own] of readings) {
    if (!own.some((e) => inWindow(window, time(e)))) {
      continue;
    }
    const spend = cumulativeOf(own, window[1], options.prices);
    const stamped = own.some((e) => e.idea !== undefined && e.idea !== NO_IDEA);
    const link = links.get(name);
    const bucket = bucketFor(buckets, stamped, link);
    bucket.sessions += 1;
    bucket.spend = addSpend(bucket.spend, spend);
    if (!stamped && link?.idea !== undefined) {
      byIdea.set(link.idea, addSpend(byIdea.get(link.idea) ?? NO_SPEND, spend));
    }
  }
  const all = {
    sessions:
      buckets.attributed.sessions +
      buckets.noIdea.sessions +
      buckets.noPullRequest.sessions,
    tokens:
      buckets.attributed.spend.tokens +
      buckets.noIdea.spend.tokens +
      buckets.noPullRequest.spend.tokens,
  };
  return {
    byIdea,
    figure: {
      attributed: bucketOf(
        buckets.attributed.sessions,
        buckets.attributed.spend,
      ),
      noIdea: bucketOf(buckets.noIdea.sessions, buckets.noIdea.spend),
      noPullRequest: bucketOf(
        buckets.noPullRequest.sessions,
        buckets.noPullRequest.spend,
      ),
      unjoinable: unjoinableIn(events, window),
      share: shareOf(buckets.attributed.spend.tokens, all, options.minimum),
    },
  };
}
