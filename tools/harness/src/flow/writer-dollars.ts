import type { LedgerEvent } from "../ledger/index.js";
import type { Stage } from "./stages.js";
import { tokenSession } from "./merged-tokens.js";
import { time } from "./github-waits.js";
import type { ModelPrice, Rates } from "./writer-prices.js";

export type PriceTable = Readonly<Record<string, ModelPrice>>;

export interface Kinds {
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
}

export interface Counts {
  low: Kinds;
  high: Kinds;
}

const ZERO_KINDS: Kinds = {
  input: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
  output: 0,
};

export const NO_COUNTS: Counts = { low: ZERO_KINDS, high: ZERO_KINDS };

export function countsOf(event: LedgerEvent): Counts {
  return {
    low: {
      input: event.lowInput ?? 0,
      cacheWrite5m: event.lowCacheWrite5m ?? 0,
      cacheWrite1h: event.lowCacheWrite1h ?? 0,
      cacheRead: event.lowCacheRead ?? 0,
      output: event.lowOutput ?? 0,
    },
    high: {
      input: event.highInput ?? 0,
      cacheWrite5m: event.highCacheWrite5m ?? 0,
      cacheWrite1h: event.highCacheWrite1h ?? 0,
      cacheRead: event.highCacheRead ?? 0,
      output: event.highOutput ?? 0,
    },
  };
}

const addKinds = (a: Kinds, b: Kinds): Kinds => ({
  input: a.input + b.input,
  cacheWrite5m: a.cacheWrite5m + b.cacheWrite5m,
  cacheWrite1h: a.cacheWrite1h + b.cacheWrite1h,
  cacheRead: a.cacheRead + b.cacheRead,
  output: a.output + b.output,
});

const subKinds = (a: Kinds, b: Kinds): Kinds => ({
  input: a.input - b.input,
  cacheWrite5m: a.cacheWrite5m - b.cacheWrite5m,
  cacheWrite1h: a.cacheWrite1h - b.cacheWrite1h,
  cacheRead: a.cacheRead - b.cacheRead,
  output: a.output - b.output,
});

export const addCounts = (a: Counts, b: Counts): Counts => ({
  low: addKinds(a.low, b.low),
  high: addKinds(a.high, b.high),
});

export const subCounts = (b: Counts, a: Counts): Counts => ({
  low: subKinds(b.low, a.low),
  high: subKinds(b.high, a.high),
});

function kindsDollars(k: Kinds, rates: Rates): number {
  return (
    (k.input * rates.inputPerMTok +
      k.cacheWrite5m * rates.cacheWrite5mPerMTok +
      k.cacheWrite1h * rates.cacheWrite1hPerMTok +
      k.cacheRead * rates.cacheReadPerMTok +
      k.output * rates.outputPerMTok) /
    1_000_000
  );
}

export function priceCounts(
  counts: Counts,
  model: string,
  prices: PriceTable,
): number | undefined {
  const price = Object.hasOwn(prices, model) ? prices[model] : undefined;
  if (price === undefined) {
    return undefined;
  }
  return (
    kindsDollars(counts.low, price) +
    kindsDollars(counts.high, price.overStep ?? price)
  );
}

export interface SessionSpend {
  stage: Stage;
  byModel: Map<string, Counts>;
}

export interface Reading {
  at: number;
  key: string;
  stage: Stage;
  model: string;
  counts: Counts;
}

export function readingsOf(
  events: LedgerEvent[],
  stageOf: (event: LedgerEvent) => Stage,
): Reading[] {
  const readings: Reading[] = [];
  for (const event of events) {
    const model = event.model;
    if (event.kind !== "token.split" || model === undefined) {
      continue;
    }
    readings.push({
      at: time(event),
      key: event.agent ?? tokenSession(event),
      stage: stageOf(event),
      model,
      counts: countsOf(event),
    });
  }
  return readings;
}

export function spendFromReadings(
  readings: readonly Reading[],
  before: number,
): Map<string, SessionSpend> {
  const latest = new Map<
    string,
    {
      at: number;
      stage: Stage;
      byModel: Map<string, { at: number; counts: Counts }>;
    }
  >();
  for (const reading of readings) {
    const { at } = reading;
    if (at >= before) {
      continue;
    }
    const seen = latest.get(reading.key);
    const session = seen ?? {
      at,
      stage: reading.stage,
      byModel: new Map(),
    };
    if (seen === undefined || at >= seen.at) {
      session.at = at;
      session.stage = reading.stage;
    }
    const model = session.byModel.get(reading.model);
    if (model === undefined || at >= model.at) {
      session.byModel.set(reading.model, { at, counts: reading.counts });
    }
    latest.set(reading.key, session);
  }
  return new Map(
    [...latest].map(([key, v]) => [
      key,
      {
        stage: v.stage,
        byModel: new Map([...v.byModel].map(([model, m]) => [model, m.counts])),
      },
    ]),
  );
}

export function spendBefore(
  events: LedgerEvent[],
  before: number,
  stageOf: (event: LedgerEvent) => Stage,
): Map<string, SessionSpend> {
  return spendFromReadings(readingsOf(events, stageOf), before);
}
