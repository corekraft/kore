import { freshnessOf, type Freshness } from './freshness';
import type { Lane, LaneBenchRow, LanePull, LaneWriter } from './verdict';

export type LaneState = 'ok' | 'blocked' | 'grey';

export interface BenchRow {
  readonly row: string;
  readonly writers: string;
  readonly start: string;
  readonly memory: string;
  readonly outcome: string;
}

export interface LaneRow {
  readonly name: string;
  readonly state: LaneState;
  readonly silent: boolean;
  readonly goal: string;
  readonly now: string;
  readonly blockers: string;
  readonly asks: string;
  readonly pulls: readonly LanePull[];
  readonly working: string;
  readonly writers: readonly string[];
  readonly lastActivityAt: string;
  readonly asOf: string;
  readonly freshness: Freshness;
  readonly bench: readonly BenchRow[];
}

export function laneRowsOf(lanes: readonly Lane[], now: Date, failed: boolean): LaneRow[] {
  return [...lanes].sort(silentLastThenBlockedFirst).map((lane) => rowOf(lane, now, failed));
}

function silentLastThenBlockedFirst(left: Lane, right: Lane): number {
  return Number(left.silent) - Number(right.silent) || Number(isBlocked(right)) - Number(isBlocked(left));
}

function isBlocked(lane: Lane): boolean {
  return lane.blockers.length > 0;
}

function rowOf(lane: Lane, now: Date, failed: boolean): LaneRow {
  const freshness = freshnessOf('idea', lane.asOf, now);
  const working = lane.writers.filter((writer) => writer.state === 'working');
  return {
    name: lane.name,
    state: stateOf(lane, failed || lane.silent || freshness !== 'fresh'),
    silent: lane.silent,
    goal: lane.goal,
    now: lane.now,
    blockers: countAndFirst(lane.blockers),
    asks: countAndFirst(lane.asks),
    pulls: lane.pulls,
    working: `${String(working.length)} working`,
    writers: working.map(writerText),
    lastActivityAt: lane.lastActivityAt,
    asOf: lane.asOf,
    freshness,
    bench: lane.bench.map(benchRowOf),
  };
}

function stateOf(lane: Lane, grey: boolean): LaneState {
  if (grey) return 'grey';
  return isBlocked(lane) ? 'blocked' : 'ok';
}

function countAndFirst(entries: readonly { readonly text: string }[]): string {
  return entries.length === 0 ? 'none' : `${String(entries.length)}: ${entries[0].text}`;
}

function writerText(writer: LaneWriter): string {
  const place = `${writer.name}, ${writer.runtime}`;
  if (writer.runtime === 'host') return place;
  return `${place}, start ${measured(writer.startMs, 'ms')}, memory ${measured(writer.memoryMb, 'MB')}`;
}

function measured(value: number | null, unit: string): string {
  return value === null ? 'not measured' : `${String(value)} ${unit}`;
}

function benchRowOf(bench: LaneBenchRow): BenchRow {
  return {
    row: bench.row,
    writers: String(bench.writers),
    start: measured(bench.startMs, 'ms'),
    memory: measured(bench.memoryMb, 'MB'),
    outcome: bench.outcome,
  };
}
