import type { Runner } from "../runtime/index.js";

export interface RateGh {
  runner: Runner;
  refresh(): Promise<void>;
}

export const RATE_LIMITED = /rate limit|HTTP 403|HTTP 429/i;

export const RATE_RESERVE = 1500;
export const POLL_REQUEST_BUDGET = 150;
export const POLL_SHARES = { windowed: 50, ready: 70, overturns: 30 } as const;
export type PollShare = keyof typeof POLL_SHARES;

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
