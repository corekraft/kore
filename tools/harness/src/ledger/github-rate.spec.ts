import { describe, expect, it, vi } from "vitest";
import { fakeRunner, ok } from "./ledger-support.js";
import {
  BudgetSpent,
  POLL_REQUEST_BUDGET,
  POLL_SHARES,
  RATE_LIMITED,
  RATE_RESERVE,
  rateLimited,
  underReserve,
} from "./github-rate.js";

function gh(answer: string) {
  const runner = fakeRunner();
  runner.run.mockResolvedValue(ok(answer));
  return { runner, refresh: vi.fn(() => Promise.resolve()) };
}

describe("rateLimited", () => {
  it("names the time the core rate limit resets, and the call that hit it", async () => {
    const message = await rateLimited(
      gh('{"resources":{"core":{"reset":1769904000}}}'),
      "issue list",
    );
    expect(message).toBe(
      "gh issue list hit the GitHub rate limit. Retry after 2026-02-01T00:00:00.000Z; rerun the command then (gh api rate_limit shows the reset time).",
    );
  });

  it("says to retry in a few minutes when gh cannot say when the limit resets", async () => {
    const message = await rateLimited(gh("{}"), "pr list");
    expect(message).toBe(
      "gh pr list hit the GitHub rate limit. Retry in a few minutes; rerun the command then (gh api rate_limit shows the reset time).",
    );
  });

  it("says to retry in a few minutes when gh prints no JSON for the rate limit", async () => {
    const message = await rateLimited(gh("not json"), "api graphql");
    expect(message).toContain("Retry in a few minutes");
  });

  it("names the GraphQL quota's reset time, not the core quota's, when the GraphQL quota is the one hit", async () => {
    const message = await rateLimited(
      gh(
        '{"resources":{"core":{"reset":1769904000},"graphql":{"reset":1769907600}}}',
      ),
      "the commits",
      "graphql",
    );
    expect(message).toBe(
      "gh the commits hit the GitHub GraphQL rate limit. Retry after 2026-02-01T01:00:00.000Z; rerun the command then (gh api rate_limit shows the reset time).",
    );
  });

  it("says to rerun the command, not to poll again, so a command that does not poll is not told to", async () => {
    const message = await rateLimited(
      gh('{"resources":{"graphql":{"reset":1769907600}}}'),
      "the commits",
      "graphql",
    );
    expect(message).toContain("rerun the command");
    expect(message).not.toContain("poll");
  });

  it("says to retry in a few minutes when the GraphQL quota has no reset time", async () => {
    const message = await rateLimited(
      gh('{"resources":{"core":{"reset":1769904000}}}'),
      "the commits",
      "graphql",
    );
    expect(message).toBe(
      "gh the commits hit the GitHub GraphQL rate limit. Retry in a few minutes; rerun the command then (gh api rate_limit shows the reset time).",
    );
  });
});

describe("RATE_LIMITED", () => {
  it("matches the wording gh gives for a rate limit, and nothing else", () => {
    expect(RATE_LIMITED.test("API rate limit exceeded")).toBe(true);
    expect(RATE_LIMITED.test("HTTP 403: forbidden")).toBe(true);
    expect(RATE_LIMITED.test("HTTP 429: too many requests")).toBe(true);
    expect(RATE_LIMITED.test("exit code 1: boom")).toBe(false);
  });
});

const limits = (core: number, graphql: number) =>
  JSON.stringify({
    resources: {
      core: { remaining: core, reset: 1769904000 },
      graphql: { remaining: graphql, reset: 1769904000 },
    },
  });

describe("underReserve: the rate check before any listing (#2517)", () => {
  it("lets the poll start when both the core and the GraphQL requests left reach the reserve", async () => {
    const { runner } = gh(limits(RATE_RESERVE, RATE_RESERVE));

    expect(await underReserve(runner)).toBeUndefined();
    expect(runner.run.mock.calls).toEqual([["gh", ["api", "rate_limit"]]]);
  });

  it("refuses the poll when the core requests left are under the reserve, naming the count and the reset time", async () => {
    const { runner } = gh(limits(RATE_RESERVE - 1, 5000));

    expect(await underReserve(runner)).toBe(
      `GitHub has ${RATE_RESERVE - 1} core requests left, under the reserve of ${RATE_RESERVE} (RATE_RESERVE in github-rate.ts) kept for the other sessions on this login, so this poll read and recorded nothing. The limit resets at 2026-02-01T00:00:00.000Z; the next poll after that reads what this one skipped.`,
    );
  });

  it("refuses the poll when the GraphQL requests left are under the reserve", async () => {
    const { runner } = gh(limits(5000, 10));

    expect(await underReserve(runner)).toContain(
      "GitHub has 10 graphql requests left",
    );
  });

  it("lets the poll start when gh cannot say what is left, since the budget still bounds it", async () => {
    expect(await underReserve(gh("not json").runner)).toBeUndefined();
    expect(await underReserve(gh("{}").runner)).toBeUndefined();
  });
});

describe("the poll's request budget", () => {
  it("splits the budget into fixed shares that add up to it, so no pass starves another", () => {
    expect(
      POLL_SHARES.windowed + POLL_SHARES.ready + POLL_SHARES.overturns,
    ).toBe(POLL_REQUEST_BUDGET);
  });

  it("names the share that ran out and its size when a call is refused", () => {
    const spent = new BudgetSpent("ready", 70);

    expect(spent).toBeInstanceOf(Error);
    expect(spent.share).toBe("ready");
    expect(spent.message).toBe(
      "The ready share of the poll's gh request budget, 70 calls, is spent.",
    );
  });
});
