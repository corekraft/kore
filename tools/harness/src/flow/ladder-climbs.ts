import type { CapabilityStatus } from "../kb/index.js";
import { capabilityRung, RUNGS, type CapabilityFacts } from "./ladder-rungs.js";

export const STARTING_POSITION = new Date("2026-11-28T23:59:59.999Z");

const START = STARTING_POSITION.getTime();

export interface FactsObservation {
  at: Date;
  facts: CapabilityFacts;
}

export interface RungHistory {
  capability: string;
  products: [string, ...string[]];
  observations: readonly FactsObservation[];
}

export interface RungCount {
  climbs: number;
  falls: number;
}

export interface LadderWeek {
  week: string;
  overall: RungCount;
  byProduct: Record<string, RungCount>;
}

export interface LadderClimbs {
  overall: RungCount;
  byProduct: Record<string, RungCount>;
  weeks: LadderWeek[];
}

export interface LadderFall {
  capability: string;
  product: string;
  rung: CapabilityStatus;
  at: Date;
}

interface Move {
  week: string;
  product: string;
  capability: string;
  at: number;
  from: number;
  to: number;
  climbs: number;
  falls: number;
}

function placeOf(rung: CapabilityStatus | undefined): number {
  return rung === undefined ? -1 : RUNGS.indexOf(rung);
}

export function weekOf(time: number): string {
  const date = new Date(time);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  const monday = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() - sinceMonday,
    ),
  );
  return monday.toISOString().slice(0, 10);
}

function factsAt(
  observations: readonly FactsObservation[],
  time: number,
): CapabilityFacts | undefined {
  let latest: FactsObservation | undefined;
  for (const observation of observations) {
    const read = observation.at.getTime();
    if (read <= time && (latest === undefined || read > latest.at.getTime())) {
      latest = observation;
    }
  }
  return latest?.facts;
}

function rungAt(
  observations: readonly FactsObservation[],
  time: number,
): CapabilityStatus | undefined {
  const facts = factsAt(observations, time);
  return facts === undefined
    ? undefined
    : capabilityRung(facts, new Date(time));
}

function changeTimes(observations: readonly FactsObservation[]): number[] {
  const times = new Set<number>();
  for (const { at, facts } of observations) {
    times.add(at.getTime());
    for (const item of facts.items) {
      if (item.doneAt !== undefined) {
        times.add(item.doneAt.getTime());
      }
    }
    for (const date of facts.acceptedAdrs) {
      times.add(date.getTime());
    }
    for (const record of [...facts.proofs, ...facts.activations]) {
      times.add(record.at.getTime());
    }
  }
  return [...times].filter((time) => time > START).sort((a, b) => a - b);
}

function movesOf(history: RungHistory): Move[] {
  const [product] = history.products;
  const moves: Move[] = [];
  let place = placeOf(rungAt(history.observations, START));
  for (const time of changeTimes(history.observations)) {
    const next = placeOf(rungAt(history.observations, time));
    if (next !== place) {
      moves.push({
        week: weekOf(time),
        product,
        capability: history.capability,
        at: time,
        from: place,
        to: next,
        climbs: Math.max(next - place, 0),
        falls: Math.max(place - next, 0),
      });
      place = next;
    }
  }
  return moves;
}

function sortedUnique(products: readonly string[]): string[] {
  return [...new Set(products)].sort();
}

function totalOf(moves: readonly Move[]): RungCount {
  return moves.reduce<RungCount>(
    (total, move) => ({
      climbs: total.climbs + move.climbs,
      falls: total.falls + move.falls,
    }),
    { climbs: 0, falls: 0 },
  );
}

function byProductOf(
  moves: readonly Move[],
  products: readonly string[],
): Record<string, RungCount> {
  return Object.fromEntries(
    products.map((product) => [
      product,
      totalOf(moves.filter((move) => move.product === product)),
    ]),
  );
}

function fallsOf(move: Move): LadderFall[] {
  return RUNGS.slice(move.to + 1, move.from + 1).map((rung) => ({
    capability: move.capability,
    product: move.product,
    rung,
    at: new Date(move.at),
  }));
}

function fallOrder(a: LadderFall, b: LadderFall): number {
  return (
    a.at.getTime() - b.at.getTime() ||
    textOrder(a.capability, b.capability) ||
    placeOf(a.rung) - placeOf(b.rung)
  );
}

function textOrder(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

export function ladderFalls(histories: readonly RungHistory[]): LadderFall[] {
  return histories.flatMap(movesOf).flatMap(fallsOf).sort(fallOrder);
}

export function ladderClimbs(histories: readonly RungHistory[]): LadderClimbs {
  const moves = histories.flatMap(movesOf);
  const weeks = sortedUnique(moves.map((move) => move.week)).map(
    (week): LadderWeek => {
      const inWeek = moves.filter((move) => move.week === week);
      return {
        week,
        overall: totalOf(inWeek),
        byProduct: byProductOf(
          inWeek,
          sortedUnique(inWeek.map((move) => move.product)),
        ),
      };
    },
  );
  return {
    overall: totalOf(moves),
    byProduct: byProductOf(
      moves,
      sortedUnique(histories.map((history) => history.products[0])),
    ),
    weeks,
  };
}
