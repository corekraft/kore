import { CommandError, type Runner } from "../runtime/index.js";
import {
  countCanaryMinutes,
  type CanaryCounters,
  type CanaryExclusion,
  type DayCounters,
  type DuplicateRecord,
  type UnreadableLine,
} from "./counters.js";
import { readDayFiles } from "./reader.js";

const NAMESPACE = "canary-prober";
const DAY_FORM = /^\d{4}-\d{2}-\d{2}$/;

export interface ReportRequest {
  context?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface ReportPorts {
  runner: Runner;
  now: Date;
}

export interface CanaryReport {
  context: string;
  from: string;
  to: string;
  days: DayCounters[];
  exclusions: CanaryExclusion[];
  unreadable: UnreadableLine[];
  duplicates: DuplicateRecord[];
}

function isRealDay(value: string): boolean {
  const time = Date.parse(`${value}T00:00Z`);
  return (
    DAY_FORM.test(value) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value
  );
}

function requireContext(context: string | undefined): string {
  if (context === undefined || context.trim() === "") {
    throw new CommandError(
      "The canary report needs a kubectl context name. Pass --context <name>, the context this environment is configured with. The current context is never used.",
    );
  }
  return context;
}

function requireDay(flag: string, value: string | undefined): string {
  if (value === undefined) {
    throw new CommandError(
      "The canary report needs a first day. Pass --from <yyyy-mm-dd>, such as --from 2026-12-06.",
    );
  }
  if (!isRealDay(value)) {
    throw new CommandError(
      `--${flag} must be a day in the form yyyy-mm-dd, such as 2026-12-06, got ${value}. Pass --${flag} <yyyy-mm-dd>.`,
    );
  }
  return value;
}

function rangeOf(from: string, to: string | undefined): [string, string] {
  if (to === undefined) {
    return [from, from];
  }
  requireDay("to", to);
  if (to < from) {
    throw new CommandError(
      `--to must not be before --from, got --to ${to} and --from ${from}. Pass a --to on or after ${from}, or leave out --to for the single day --from.`,
    );
  }
  return [from, to];
}

function untilMinute(now: Date): string {
  return `${now.toISOString().slice(0, 16)}Z`;
}

interface RangeRead {
  context: string;
  fromDay: string;
  toDay: string;
}

async function readRange(runner: Runner, range: RangeRead) {
  try {
    return await readDayFiles(runner, {
      context: range.context,
      namespace: NAMESPACE,
      fromDay: range.fromDay,
      toDay: range.toDay,
    });
  } catch (error) {
    if (error instanceof Error) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

export async function canaryReport(
  request: ReportRequest,
  ports: ReportPorts,
): Promise<CanaryReport> {
  const context = requireContext(request.context);
  const from = requireDay("from", request.from);
  const [fromDay, toDay] = rangeOf(from, request.to);
  const days = await readRange(ports.runner, { context, fromDay, toDay });
  const counters: CanaryCounters = countCanaryMinutes({
    lines: days.flatMap((day) => day.lines),
    exclusions: [],
    fromDay,
    toDay,
    until: untilMinute(ports.now),
  });
  return {
    context,
    from: fromDay,
    to: toDay,
    days: counters.days,
    exclusions: [],
    unreadable: counters.unreadable,
    duplicates: counters.duplicates,
  };
}
