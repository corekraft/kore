// The rungs a capability climbs and loses per week, overall and per product (plan 18, step 1b, the capability ladder). Pure: each capability's GitHub facts come in with the time they were read, capabilityRung gives its rung at each time the facts change, and nothing is read from GitHub or the clock. A climb is a rung crossed upward after the starting position, each rung once; a fall is a rung lost. The two are reported apart and never netted. Docs: infra/plans/18-product-lanes.md (Step 1b); GLOSSARY.md § Progress and evidence.
import type { CapabilityStatus } from "../kb/index.js";
import { capabilityRung, RUNGS, type CapabilityFacts } from "./ladder-rungs.js";

/** The starting position: the rungs held at the end of 2026-11-28 (UTC). A rung held then is not a climb. */
export const STARTING_POSITION = new Date("2026-11-28T23:59:59.999Z");

const START = STARTING_POSITION.getTime();

/** One capability's GitHub facts, as read at one time. */
export interface FactsObservation {
  at: Date;
  facts: CapabilityFacts;
}

/** One capability's rung history. Its first listed product takes its climbs and falls, so the products sum to the overall total. */
export interface RungHistory {
  capability: string;
  products: [string, ...string[]];
  observations: readonly FactsObservation[];
}

/** Rungs climbed and rungs lost. The two are never netted. */
export interface RungCount {
  climbs: number;
  falls: number;
}

/** The climbs and falls in one week, from its Monday to the Sunday after, in UTC. */
export interface LadderWeek {
  /** The Monday that starts the week, as yyyy-mm-dd. */
  week: string;
  overall: RungCount;
  /** The products that moved in the week. */
  byProduct: Record<string, RungCount>;
}

/** Climbs and falls overall, per product and per week. */
export interface LadderClimbs {
  overall: RungCount;
  /** Every product a history lists first, including one that did not move. */
  byProduct: Record<string, RungCount>;
  /** The weeks that moved, oldest first. */
  weeks: LadderWeek[];
}

/** A rung a capability held after the starting position and lost: when, and in which product's falls it sums. */
export interface LadderFall {
  capability: string;
  /** The capability's first listed product, the one its falls sum under. */
  product: string;
  /** The rung lost. */
  rung: CapabilityStatus;
  /** When the rung was lost. */
  at: Date;
}

/** One change of rung after the starting position, booked to a week and a product, with the places it moved between (-1 for none). */
interface Move {
  week: string;
  product: string;
  capability: string;
  /** When the rung changed, in ms since the epoch. */
  at: number;
  from: number;
  to: number;
  climbs: number;
  falls: number;
}

/** A rung's place on the ladder; -1 when the capability holds no rung. */
function placeOf(rung: CapabilityStatus | undefined): number {
  return rung === undefined ? -1 : RUNGS.indexOf(rung);
}

/** The Monday, in UTC, that starts the week of a time, as yyyy-mm-dd. */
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

/** The facts in effect at a time: those of the latest observation read at or before it. */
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

/** The rung a capability holds at a time, or none when no observation was read by then. */
function rungAt(
  observations: readonly FactsObservation[],
  time: number,
): CapabilityStatus | undefined {
  const facts = factsAt(observations, time);
  return facts === undefined
    ? undefined
    : capabilityRung(facts, new Date(time));
}

/** Every time after the starting position at which a rung can change: an observation, or a date recorded in the facts. */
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

/** The rung changes of one history after the starting position. Each change is one move: its climbs are the rungs crossed upward, its falls the rungs lost, never both. */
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

/** The sorted products, each named once. */
function sortedUnique(products: readonly string[]): string[] {
  return [...new Set(products)].sort();
}

/** The climbs and falls of some moves, summed. */
function totalOf(moves: readonly Move[]): RungCount {
  return moves.reduce<RungCount>(
    (total, move) => ({
      climbs: total.climbs + move.climbs,
      falls: total.falls + move.falls,
    }),
    { climbs: 0, falls: 0 },
  );
}

/** The climbs and falls of some moves, summed for each of the given products. */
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

/** The falls of one move: one per rung lost, each at the time of the move; a climb has none. */
function fallsOf(move: Move): LadderFall[] {
  return RUNGS.slice(move.to + 1, move.from + 1).map((rung) => ({
    capability: move.capability,
    product: move.product,
    rung,
    at: new Date(move.at),
  }));
}

/** Oldest first, then by capability, then by rung in ladder order, so a tie reads the same every time. */
function fallOrder(a: LadderFall, b: LadderFall): number {
  return (
    a.at.getTime() - b.at.getTime() ||
    textOrder(a.capability, b.capability) ||
    placeOf(a.rung) - placeOf(b.rung)
  );
}

/** A plain text order that reads the same on every machine. */
function textOrder(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/**
 * The falls across the capabilities' histories, one entry per rung lost: a drop of two rungs gives two entries, both at the time of the drop, so their count is the falls total ladderClimbs reports. Oldest first, then by capability.
 */
export function ladderFalls(histories: readonly RungHistory[]): LadderFall[] {
  return histories.flatMap(movesOf).flatMap(fallsOf).sort(fallOrder);
}

/**
 * The rungs climbed and lost per week, overall and per product, across the capabilities' histories. Each history's starting position is the rung it held at the end of 2026-11-28; a rung held then is not a climb, and a skipped rung counts once for each rung it crosses.
 */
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
