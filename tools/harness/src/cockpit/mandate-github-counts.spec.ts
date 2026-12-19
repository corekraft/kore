import { describe, expect, it } from "vitest";
import { githubMandateSourceOf } from "./mandate-github.js";
import { TOKEN, sourceWith } from "./mandate-github-support.js";

const SEARCH = "is%3Aissue";

function saying(warnings: string[], ...parts: string[]): boolean {
  return warnings.some((line) => parts.every((part) => line.includes(part)));
}

describe("the rate limit of the issue search", () => {
  it("says the search rate limit is spent when GitHub answers 403 with a rate limit message", async () => {
    const { source, warnings } = sourceWith({
      [SEARCH]: { status: 403, body: { message: "API rate limit exceeded." } },
    });

    expect(await source.issueCount("tier:now-1")).toBeNull();
    expect(
      saying(warnings, "tier:now-1", "search rate limit is spent", "403"),
    ).toBe(true);
  });

  it("says the search rate limit is spent when GitHub answers 429", async () => {
    const { source, warnings } = sourceWith({
      [SEARCH]: { status: 429, body: { message: "Too many requests." } },
    });

    expect(await source.issueCount("names")).toBeNull();
    expect(saying(warnings, "names", "search rate limit is spent", "429")).toBe(
      true,
    );
  });
});

describe("the causes that are not a rate limit", () => {
  it("says GitHub refused the search, and names the token, when a 403 is not a rate limit", async () => {
    const { source, warnings } = sourceWith({
      [SEARCH]: { status: 403, body: { message: "Resource not accessible" } },
    });

    expect(await source.issueCount("data")).toBeNull();
    expect(
      saying(warnings, "data", "refused the issue search", "GITHUB_TOKEN"),
    ).toBe(true);
  });

  it("says the request failed when the network fails during the search", async () => {
    const warnings: string[] = [];
    const source = githubMandateSourceOf({
      token: TOKEN,
      fetch: async () => {
        throw new Error("connection reset");
      },
      warn: (line) => warnings.push(line),
    });

    expect(await source.issueCount("prod-path")).toBeNull();
    expect(saying(warnings, "prod-path", "the request to GitHub failed")).toBe(
      true,
    );
  });

  it("never logs the token when it names the cause of an unknown count", async () => {
    const { source, warnings } = sourceWith({
      [SEARCH]: { status: 403, body: { message: `rate limit for ${TOKEN}` } },
    });

    await source.issueCount("lanes");

    expect(warnings.some((line) => line.includes(TOKEN))).toBe(false);
  });
});
