// The share of decisions closed by default, by week of the default, and how many of those defaults were
// reverted (#2189). A decision is closed by default when decision.defaulted records it without the audit flag;
// the denominator is every decision closed that week, by default or by the owner's answer. An audit would-default
// closed nothing, so it counts in neither number and is reported apart. Pure: the events and issues come in;
// nothing is read from GitHub, the ledger or the clock.
import { weekOf } from "./ladder-climbs.js";

/** One decision.defaulted event: the decision's issue number and when the default was recorded. */
export interface DefaultEvent {
  number: number;
  at: Date;
}

/** One closed decision issue, and when GitHub closed it. */
export interface ClosedDecision {
  number: number;
  closedAt: Date;
}

/** What the share is read from: the defaults, the audit would-defaults, the closed decisions, the overturns and the supersessions. */
export interface DefaultShareInput {
  /** decision.defaulted without the audit flag: a default that closed its decision. */
  defaulted: readonly DefaultEvent[];
  /** decision.defaulted with the audit flag: a default the audit only priced, which closed nothing. */
  wouldDefault: readonly DefaultEvent[];
  /** Every closed shape:decision issue. A decision the default closed is left out of the answered count. */
  closed: readonly ClosedDecision[];
  /** A reversal of a default: a decision.overturned event, or the owner's reply after a default comment. */
  overturns: readonly DefaultEvent[];
  /**
   * decision.superseded: a later brief that replaces an earlier decision. Its number is the earlier decision (the
   * default's issue), and its time is when the supersession was recorded.
   */
  superseded: readonly DefaultEvent[];
}

/** One week that had a default, an audit would-default or a closure, counted by its week. */
export interface DefaultWeek {
  /** The Monday, in UTC, that starts the week, as yyyy-mm-dd. */
  week: string;
  /** Decisions the default closed, by the week of the default. */
  defaulted: number;
  /** Decisions the owner answered that week, not closed by the default. */
  answered: number;
  /** Audit would-defaults that week: counted apart, in neither the share's numerator nor its denominator. */
  wouldDefault: number;
  /** Defaults that week that an owner's reply or a decision.overturned later reversed. */
  reverted: number;
  /** defaulted over defaulted plus answered; null while the week closed no decision. */
  defaultShare: number | null;
}

/** The share over every week from the first recorded default, with each week that had any activity. */
export interface DefaultShare {
  defaulted: number;
  answered: number;
  wouldDefault: number;
  reverted: number;
  /** null while no decision is closed: nothing is measured yet, so no number is invented. */
  defaultShare: number | null;
  /** The weeks from the first recorded default, oldest first. */
  weeks: DefaultWeek[];
}

const share = (defaulted: number, answered: number): number | null =>
  defaulted + answered === 0 ? null : defaulted / (defaulted + answered);

/**
 * Whether a default is reverted: an overturn on its issue at or after it, or a supersession of its issue after it.
 * A default is counted once however many of them name it, so this answers yes or no.
 */
function isReverted(input: DefaultShareInput, event: DefaultEvent): boolean {
  const overturned = input.overturns.some(
    (overturn) =>
      overturn.number === event.number &&
      overturn.at.getTime() >= event.at.getTime(),
  );
  const superseded = input.superseded.some(
    (supersession) =>
      supersession.number === event.number &&
      supersession.at.getTime() > event.at.getTime(),
  );
  return overturned || superseded;
}

/**
 * The default share by week. The weeks start at the first recorded default, of either kind, so a closure before
 * it is not counted. A default is reverted when an overturn on its issue is at or after it, or when a supersession
 * of its issue is after it; either counts it once, in its week of default.
 */
export function defaultShare(input: DefaultShareInput): DefaultShare {
  const recorded = [...input.defaulted, ...input.wouldDefault].map((event) =>
    event.at.getTime(),
  );
  if (recorded.length === 0) {
    return {
      defaulted: 0,
      answered: 0,
      wouldDefault: 0,
      reverted: 0,
      defaultShare: null,
      weeks: [],
    };
  }
  const start = weekOf(Math.min(...recorded));
  const defaultedIssues = new Set(input.defaulted.map((event) => event.number));
  // A decision the owner answered: closed, and not closed by a default.
  const answeredAt = input.closed
    .filter((closed) => !defaultedIssues.has(closed.number))
    .map((closed) => closed.closedAt)
    .filter((at) => weekOf(at.getTime()) >= start);
  const weekOfEvent = (event: DefaultEvent) => weekOf(event.at.getTime());
  const weeks = [
    ...new Set([
      ...input.defaulted.map(weekOfEvent),
      ...input.wouldDefault.map(weekOfEvent),
      ...answeredAt.map((at) => weekOf(at.getTime())),
    ]),
  ]
    .sort()
    .map((week): DefaultWeek => {
      const defaulted = input.defaulted.filter(
        (event) => weekOfEvent(event) === week,
      );
      const answered = answeredAt.filter(
        (at) => weekOf(at.getTime()) === week,
      ).length;
      return {
        week,
        defaulted: defaulted.length,
        answered,
        wouldDefault: input.wouldDefault.filter(
          (event) => weekOfEvent(event) === week,
        ).length,
        reverted: defaulted.filter((event) => isReverted(input, event)).length,
        defaultShare: share(defaulted.length, answered),
      };
    });
  const total = (pick: (week: DefaultWeek) => number) =>
    weeks.reduce((sum, week) => sum + pick(week), 0);
  const defaulted = total((week) => week.defaulted);
  const answered = total((week) => week.answered);
  return {
    defaulted,
    answered,
    wouldDefault: total((week) => week.wouldDefault),
    reverted: total((week) => week.reverted),
    defaultShare: share(defaulted, answered),
    weeks,
  };
}
