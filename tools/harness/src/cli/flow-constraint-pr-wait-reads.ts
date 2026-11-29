// The pull requests the PR wait reads from GitHub (#2321): the open ones, and the ones merged in the window, read a week at a time so that each gh call stays under its listing limit. Read-only: gh pr list calls through the injected runner. The flow domain takes them as plain values (flow/pr-wait.ts), and the safety pattern is the judge's own reading of the body.
import type { PrWaitPull, Span } from "../flow/index.js";
import { parseDeclaration } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { listing } from "./flow-constraint-pulls.js";

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

const OPEN_AT_LIMIT =
  "gh pr list returned 1000 open pull requests, the most one listing returns, so the PR wait would miss some. Rerun once some have merged or closed.";
const mergedAtLimit = (from: string, to: string) =>
  `gh pr list returned 1000 pull requests merged from ${from} to ${to}, the most one listing returns, so the PR wait would miss some. Rerun with a narrower window: --since and --until a day or two apart inside that week, so its listing reads fewer merges.`;

type Raw = Record<string, unknown>;

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The UTC day a time falls on, as milliseconds at its midnight. */
const dayOf = (ms: number): number => Math.floor(ms / DAY_MS) * DAY_MS;

/** The weeks a window covers, each as the first and last day of a gh search range; the last week ends at the window's last day. */
export function weeksOf([from, to]: Span): [string, string][] {
  const last = dayOf(to);
  const weeks: [string, string][] = [];
  for (let start = dayOf(from); start <= last; start += WEEK_DAYS * DAY_MS) {
    const end = Math.min(start + (WEEK_DAYS - 1) * DAY_MS, last);
    weeks.push([isoDay(start), isoDay(end)]);
  }
  return weeks;
}

/** A GitHub time as a date; undefined when it is not a time. */
const timeOf = (value: unknown): Date | undefined => {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? undefined : new Date(time);
};

/** One gh entry as the PR wait reads it, or undefined when gh printed no number or opening time. */
function pullOf(raw: Raw): PrWaitPull | undefined {
  const number = raw["number"];
  const createdAt = timeOf(raw["createdAt"]);
  if (typeof number !== "number" || createdAt === undefined) {
    return undefined;
  }
  const closedAt = timeOf(raw["closedAt"]);
  const mergedAt = timeOf(raw["mergedAt"]);
  const body = typeof raw["body"] === "string" ? raw["body"] : "";
  const declared = parseDeclaration(body);
  return {
    number,
    createdAt,
    ...(closedAt === undefined ? {} : { closedAt }),
    ...(mergedAt === undefined ? {} : { mergedAt }),
    ...(declared.ok ? { safetyPattern: declared.pattern } : {}),
  };
}

/**
 * The pull requests the PR wait reads: those open now, then those merged in the window, a week per gh call. A number that
 * appears twice keeps its first reading, so a merge that landed between the two listings counts as merged. A refusal from
 * gh comes back as its message.
 */
export async function prWaitPullsOf(
  context: CommandContext,
  window: Span,
): Promise<PrWaitPull[] | { error: string }> {
  const { runner } = context.deps;
  const open = await listing(runner, ["--state", "open"], OPEN_AT_LIMIT);
  if (typeof open === "string") {
    return { error: open };
  }
  const merged: Raw[] = [];
  for (const [from, to] of weeksOf(window)) {
    const week = await listing(
      runner,
      ["--state", "merged", "--search", `merged:${from}..${to}`],
      mergedAtLimit(from, to),
    );
    if (typeof week === "string") {
      return { error: week };
    }
    merged.push(...week);
  }
  const byNumber = new Map<number, PrWaitPull>();
  for (const raw of [...merged, ...open]) {
    const pull = pullOf(raw);
    if (pull !== undefined && !byNumber.has(pull.number)) {
      byNumber.set(pull.number, pull);
    }
  }
  return [...byNumber.values()];
}
