import { describe, expect, it } from "vitest";
import {
  countFailureOf,
  countsOf,
  countsQueryBody,
} from "./mandate-github-counts.js";
import { TOKEN, sourceWith } from "./mandate-github-support.js";

const COUNTS = "is:issue is:closed";
const REPO = "corekraft/kore";

describe("the answer of the ticket count query", () => {
  it("reads the closed and the total counts of a label from one answer", () => {
    expect(
      countsOf({
        data: { closed: { issueCount: 12 }, total: { issueCount: 15 } },
      }),
    ).toEqual({ closed: 12, total: 15 });
  });

  it("answers no count when one of the two counts is missing", () => {
    expect(
      countsOf({ data: { closed: null, total: { issueCount: 15 } } }),
    ).toBeNull();
  });

  it("asks for both counts in one query, so a label takes one request", () => {
    const body = JSON.parse(countsQueryBody(REPO, "tier:now-1"));

    expect(body.variables.closed).toBe(
      'repo:corekraft/kore is:issue is:closed label:"tier:now-1"',
    );
    expect(body.variables.total).toBe(
      'repo:corekraft/kore is:issue label:"tier:now-1"',
    );
  });
});

describe("the cause that an unknown ticket count names", () => {
  it("names the search rate limit when GitHub answers 403 with a rate limit message", () => {
    const line = countFailureOf(
      "tier:now-1",
      { status: 403, body: { message: "API rate limit exceeded." } },
      REPO,
    );

    expect(line).toContain("tier:now-1");
    expect(line).toContain("the rate limit is spent");
  });

  it("names the search rate limit when GitHub answers 429", () => {
    const line = countFailureOf(
      "names",
      { status: 429, body: { message: "Too many requests." } },
      REPO,
    );

    expect(line).toContain("the rate limit is spent");
  });

  it("names the search rate limit when the answer reports a rate limited error", () => {
    const line = countFailureOf(
      "data",
      { status: 200, body: { errors: [{ type: "RATE_LIMITED" }] } },
      REPO,
    );

    expect(line).toContain("the rate limit is spent");
  });

  it("names the token when GitHub refuses the count for another reason", () => {
    const line = countFailureOf(
      "data",
      { status: 403, body: { message: "Resource not accessible" } },
      REPO,
    );

    expect(line).toContain("refused the count query");
    expect(line).toContain("GITHUB_TOKEN");
  });

  it("names the request when the network fails", () => {
    expect(countFailureOf("prod-path", null, REPO)).toContain(
      "the request to GitHub failed",
    );
  });
});

describe("the ticket count reader", () => {
  it("reads both counts of a label with one request", async () => {
    const { source, requested } = sourceWith({
      [COUNTS]: {
        status: 200,
        body: {
          data: { closed: { issueCount: 12 }, total: { issueCount: 15 } },
        },
      },
    });

    expect(await source.issueCount("tier:now-1")).toEqual({
      closed: 12,
      total: 15,
    });
    expect(requested.filter((call) => call.body.includes(COUNTS))).toHaveLength(
      1,
    );
  });

  it("warns the cause of an unknown count, and names the label", async () => {
    const { source, warnings } = sourceWith({
      [COUNTS]: { status: 429, body: { message: "Too many requests." } },
    });

    expect(await source.issueCount("lanes")).toBeNull();
    expect(
      warnings.some(
        (line) =>
          line.includes("lanes") && line.includes("the rate limit is spent"),
      ),
    ).toBe(true);
  });

  it("never logs the token when it names the cause of an unknown count", async () => {
    const { source, warnings } = sourceWith({
      [COUNTS]: { status: 403, body: { message: `rate limit for ${TOKEN}` } },
    });

    await source.issueCount("agent runtime");

    expect(warnings.some((line) => line.includes(TOKEN))).toBe(false);
  });
});
