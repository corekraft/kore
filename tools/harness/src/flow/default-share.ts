import { weekOf } from "./ladder-climbs.js";

export interface DefaultEvent {
  number: number;
  at: Date;
}

export interface ClosedDecision {
  number: number;
  closedAt: Date;
}

export interface DefaultShareInput {
  defaulted: readonly DefaultEvent[];
  wouldDefault: readonly DefaultEvent[];
  closed: readonly ClosedDecision[];
  overturns: readonly DefaultEvent[];
  superseded: readonly DefaultEvent[];
}

export interface DefaultWeek {
  week: string;
  defaulted: number;
  answered: number;
  wouldDefault: number;
  reverted: number;
  defaultShare: number | null;
}

export interface DefaultShare {
  defaulted: number;
  answered: number;
  wouldDefault: number;
  reverted: number;
  defaultShare: number | null;
  weeks: DefaultWeek[];
}

const share = (defaulted: number, answered: number): number | null =>
  defaulted + answered === 0 ? null : defaulted / (defaulted + answered);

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
