import type { Runner } from "../runtime/index.js";
import {
  BudgetSpent,
  POLL_SHARES,
  RATE_LIMITED,
  rateLimited,
  type PollShare,
} from "./github-rate.js";
import { isTimestamp } from "./schema.js";

export type Raw = Record<string, unknown>;

/** Runs and pull requests one `gh` listing returns; a full listing may be missing some. */
export const LIMIT = 200;
export const PAGE = 100;
/**
 * The commits, comments and events APIs: at most ten pages of the newest. A
 * poll that failed for days catches up through `since=` within this bound.
 */
export const MAX_PAGES = 10;
export const DAY_MS = 86_400_000;

export const asRecord = (value: unknown): Raw =>
  typeof value === "object" && value !== null ? (value as Raw) : {};

export const when = (value: unknown): string | undefined =>
  typeof value === "string" && isTimestamp(value) ? value : undefined;

export const count = (value: unknown): number | undefined =>
  Number.isSafeInteger(value) && (value as number) >= 1
    ? (value as number)
    : undefined;

const noop = () => Promise.resolve();

/** The request budget of one `ledger poll-github` run, shared by every pass it makes (#2517). */
export interface PollBudget {
  /** A runner whose `gh` calls count against `share`; the call past it rejects with BudgetSpent and never runs. */
  runner(share: PollShare): Runner;
  /** The `gh` calls the poll has made so far. */
  spent(): number;
}

const isRateCheck = (args: readonly string[]) =>
  args[0] === "api" && args[1] === "rate_limit";

/**
 * Counts every `gh` call made through its runners, each against its pass's share. The rate_limit
 * call is not counted: GitHub does not charge it, and a rate-limit message needs it.
 */
export function pollBudget(
  runner: Runner,
  shares: Readonly<Record<PollShare, number>> = POLL_SHARES,
): PollBudget {
  const used: Record<PollShare, number> = {
    windowed: 0,
    ready: 0,
    overturns: 0,
  };
  return {
    runner: (share) => ({
      run(command, args, options) {
        if (command === "gh" && !isRateCheck(args)) {
          if (used[share] >= shares[share]) {
            return Promise.reject(new BudgetSpent(share, shares[share]));
          }
          used[share] += 1;
        }
        return runner.run(command, args, options);
      },
    }),
    spent: () => used.windowed + used.ready + used.overturns,
  };
}

/** A failed `gh` call as a message: the rate limit with its retry time, else the cause. */
async function failure(
  runner: Runner,
  what: string,
  found: { code: number; stdout: string; stderr: string },
): Promise<string> {
  const text = `${found.stderr}${found.stdout}`.trim();
  if (RATE_LIMITED.test(text)) {
    return rateLimited({ runner, refresh: noop }, what);
  }
  return `gh ${what} failed: ${text === "" ? `exit code ${found.code}` : text}. Is gh installed and logged in (gh auth status)?`;
}

/** A `gh` call's JSON, or the message saying which call failed. */
export async function json(
  runner: Runner,
  what: string,
  args: string[],
): Promise<unknown> {
  const found = await runner.run("gh", args);
  if (found.code !== 0) {
    return await failure(runner, what, found);
  }
  try {
    return JSON.parse(found.stdout) as unknown;
  } catch {
    return `gh ${what} did not print JSON; the gh version may have changed its output.`;
  }
}

export async function list(
  runner: Runner,
  what: string,
  args: string[],
): Promise<Raw[] | string> {
  const value = await json(runner, what, args);
  if (Array.isArray(value)) {
    return value.map(asRecord);
  }
  if (typeof value === "string") {
    return value;
  }
  return `gh ${what} did not print a JSON list; the gh version may have changed its output.`;
}

/** What the pages of a listing hold: every entry when they reached the end, else the entries read and the oldest time among them. */
type Read =
  | { entries: Raw[]; complete: true }
  | { entries: Raw[]; complete: false; oldest: string | undefined };

/** Newest-first pages of a `gh api` listing, up to MAX_PAGES, stopping at a short page or one that reaches `since`. */
async function read(
  runner: Runner,
  what: string,
  path: string,
  since?: string,
): Promise<Read | string> {
  const entries: Raw[] = [];
  let oldest: string | undefined;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const got = await list(runner, what, [
      "api",
      `${path}${path.includes("?") ? "&" : "?"}per_page=${PAGE}&page=${page}`,
    ]);
    if (typeof got === "string") {
      return got;
    }
    entries.push(...got);
    const last = got.at(-1) ?? {};
    oldest = when(
      last["created_at"] ??
        asRecord(asRecord(last["commit"])["committer"])["date"],
    );
    const reached =
      since !== undefined &&
      oldest !== undefined &&
      Date.parse(oldest) <= Date.parse(since);
    if (got.length < PAGE || reached) {
      return { entries, complete: true };
    }
  }
  return { entries, complete: false, oldest };
}

const BOUND = `${MAX_PAGES * PAGE} entries, the most one poll reads (MAX_PAGES in github-gh.ts)`;

/**
 * Every entry of a listing since `since`, or a refusal: a listing that runs past MAX_PAGES fails
 * closed, since recording part of it would miss the rest.
 */
export async function pages(
  runner: Runner,
  what: string,
  path: string,
  since?: string,
): Promise<Raw[] | string> {
  const got = await read(runner, what, path, since);
  if (typeof got === "string" || got.complete) {
    return typeof got === "string" ? got : got.entries;
  }
  return since === undefined
    ? `gh ${what} had more than ${BOUND}, so some would be missing. Pass --since with a later time.`
    : `gh ${what} had more than ${BOUND.replace(" entries", ` entries since ${since}`)}, so some would be missing. The window starts a day before the latest recorded signal, and nothing is recorded until a poll succeeds, so every later poll starts there too; --since only moves the start earlier. Raise MAX_PAGES to read the whole window.`;
}

/**
 * The entries of a listing since `since`, read up to MAX_PAGES. A listing that runs past the bound
 * keeps what it read and warns, naming the stretch it did not reach and how to record it, so a poll
 * can still advance.
 */
export async function pagesUpTo(
  runner: Runner,
  what: string,
  path: string,
  since?: string,
): Promise<{ entries: Raw[]; warning?: string } | string> {
  const got = await read(runner, what, path, since);
  if (typeof got === "string" || got.complete) {
    return typeof got === "string" ? got : { entries: got.entries };
  }
  const oldest = got.oldest ?? "the oldest entry it read";
  const unread =
    since === undefined ? `before ${oldest}` : `from ${since} to ${oldest}`;
  const again =
    since === undefined
      ? "a --since that reaches back past them"
      : `--since ${since}`;
  return {
    entries: got.entries,
    warning: `gh ${what} reached back only to ${oldest} after ${BOUND}. What it read is recorded. Its entries ${unread} stay unrecorded under this bound, by design. To record them, raise MAX_PAGES in github-gh.ts and poll once more with ${again}.`,
  };
}
