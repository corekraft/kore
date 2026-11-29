import type { Runner } from "../runtime/index.js";

/** What a rate-limit message needs: the runner, and a hook to keep the poll's lock fresh. */
export interface RateGh {
  runner: Runner;
  refresh(): Promise<void>;
}

export const RATE_LIMITED = /rate limit|HTTP 403|HTTP 429/i;

/**
 * The core or GraphQL requests that must be left for a poll to start (#2517). Every lane shares one
 * login's quota, so a poll that would eat into the last of it records nothing and waits.
 */
export const RATE_RESERVE = 1500;
/** The `gh` calls one `ledger poll-github` run may make, the rate_limit check aside (#2517). */
export const POLL_REQUEST_BUDGET = 150;
/**
 * Each pass's fixed share of POLL_REQUEST_BUDGET: the windowed listings (issues, pull requests,
 * label events, runs, commits and owner actions), the ready pass and the overturns pass. A share
 * is never lent, so a long pass cannot starve the others.
 */
export const POLL_SHARES = { windowed: 50, ready: 70, overturns: 30 } as const;
export type PollShare = keyof typeof POLL_SHARES;

/** A `gh` call refused because its share of the poll's request budget is spent; the call never ran. */
export class BudgetSpent extends Error {
  constructor(
    readonly share: PollShare,
    readonly limit: number,
  ) {
    super(
      `The ${share} share of the poll's gh request budget, ${limit} calls, is spent.`,
    );
    this.name = "BudgetSpent";
  }
}

/** The ISO time the core rate limit resets, or undefined when gh cannot say. */
async function resetTime(gh: RateGh): Promise<string | undefined> {
  const found = await gh.runner.run("gh", ["api", "rate_limit"]);
  try {
    const parsed = JSON.parse(found.stdout) as unknown;
    const core = record(record(record(parsed)["resources"])["core"]);
    const reset = core["reset"];
    return typeof reset === "number" && Number.isFinite(reset)
      ? new Date(reset * 1000).toISOString()
      : undefined;
  } catch {
    return undefined;
  }
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

export async function rateLimited(gh: RateGh, what: string): Promise<string> {
  const reset = await resetTime(gh);
  const retry =
    reset === undefined ? "Retry in a few minutes" : `Retry after ${reset}`;
  return `gh ${what} hit the GitHub rate limit. ${retry}; poll again then (gh api rate_limit shows the reset time).`;
}

/**
 * Why a poll must not start: the core or GraphQL requests left are under RATE_RESERVE. Undefined
 * when enough are left, or when gh cannot say, since the request budget still bounds the poll.
 * GitHub does not count the rate_limit call against the quota.
 */
export async function underReserve(
  runner: Runner,
): Promise<string | undefined> {
  const found = await runner.run("gh", ["api", "rate_limit"]);
  let resources: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(found.stdout);
    resources = record(record(parsed)["resources"]);
  } catch {
    return undefined;
  }
  for (const name of ["core", "graphql"]) {
    const { remaining, reset } = record(resources[name]);
    if (typeof remaining !== "number" || remaining >= RATE_RESERVE) {
      continue;
    }
    const at =
      typeof reset === "number" && Number.isFinite(reset)
        ? new Date(reset * 1000).toISOString()
        : "a time gh api rate_limit shows";
    return `GitHub has ${remaining} ${name} requests left, under the reserve of ${RATE_RESERVE} (RATE_RESERVE in github-rate.ts) kept for the other sessions on this login, so this poll read and recorded nothing. The limit resets at ${at}; the next poll after that reads what this one skipped.`;
  }
  return undefined;
}
