import type { Runner } from "../runtime/index.js";

/** What a rate-limit message needs: the runner, and a hook to keep the poll's lock fresh. */
export interface RateGh {
  runner: Runner;
  refresh(): Promise<void>;
}

export const RATE_LIMITED = /rate limit|HTTP 403|HTTP 429/i;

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
