import { describe, expect, it, vi } from "vitest";
import { fakeRunner, ok } from "./ledger-support.js";
import { RATE_LIMITED, rateLimited } from "./github-rate.js";

/** A lock-refresh hook and a runner answering the rate_limit call with `answer`. */
function gh(answer: string) {
  const runner = fakeRunner();
  runner.run.mockResolvedValue(ok(answer));
  return { runner, refresh: vi.fn(() => Promise.resolve()) };
}

describe("rateLimited", () => {
  it("names the time the core rate limit resets, and the call that hit it", async () => {
    const message = await rateLimited(
      gh('{"resources":{"core":{"reset":1769904000}}}'), // 2026-02-01T00:00:00Z
      "issue list",
    );
    expect(message).toBe(
      "gh issue list hit the GitHub rate limit. Retry after 2026-02-01T00:00:00.000Z; poll again then (gh api rate_limit shows the reset time).",
    );
  });

  it("says to retry in a few minutes when gh cannot say when the limit resets", async () => {
    const message = await rateLimited(gh("{}"), "pr list");
    expect(message).toBe(
      "gh pr list hit the GitHub rate limit. Retry in a few minutes; poll again then (gh api rate_limit shows the reset time).",
    );
  });

  it("says to retry in a few minutes when gh prints no JSON for the rate limit", async () => {
    const message = await rateLimited(gh("not json"), "api graphql");
    expect(message).toContain("Retry in a few minutes");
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
