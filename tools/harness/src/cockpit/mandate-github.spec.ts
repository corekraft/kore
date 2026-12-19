import { describe, expect, it } from "vitest";
import { githubMandateSourceOf } from "./mandate-github.js";
import type { Fetch } from "./ingest.js";

const TOKEN = "read-token-for-test";

interface Reply {
  status: number;
  body?: unknown;
}

function fetchFixture(replies: Record<string, Reply>): {
  fetch: Fetch;
  requested: { url: string; headers: Record<string, string> }[];
} {
  const requested: { url: string; headers: Record<string, string> }[] = [];
  const fetch: Fetch = async (input, init) => {
    const url = input.toString();
    requested.push({
      url,
      headers: { ...(init?.headers as Record<string, string>) },
    });
    const key = Object.keys(replies).find((pattern) => url.includes(pattern));
    if (key === undefined) {
      throw new Error(`no fixture for ${url}`);
    }
    const reply = replies[key] as Reply;
    return new Response(JSON.stringify(reply.body ?? {}), {
      status: reply.status,
    });
  };
  return { fetch, requested };
}

function sourceWith(replies: Record<string, Reply>) {
  const fixture = fetchFixture(replies);
  return {
    source: githubMandateSourceOf({
      token: TOKEN,
      fetch: fixture.fetch,
    }),
    requested: fixture.requested,
  };
}

describe("the GitHub reader of the mandates", () => {
  it("counts the closed and the total tickets of a label", async () => {
    const { source } = sourceWith({
      "is%3Aissue+is%3Aclosed": { status: 200, body: { total_count: 12 } },
      "is%3Aissue+label": { status: 200, body: { total_count: 15 } },
    });

    expect(await source.issueCount("tier:now-1")).toEqual({
      closed: 12,
      total: 15,
    });
  });

  it("answers unknown when GitHub refuses the search", async () => {
    const { source } = sourceWith({
      "is%3Aissue": { status: 403, body: { message: "rate limited" } },
    });

    expect(await source.issueCount("tier:now-1")).toBeNull();
  });

  it("answers unknown when the network fails", async () => {
    const source = githubMandateSourceOf({
      token: TOKEN,
      fetch: async () => {
        throw new Error("connection reset");
      },
    });

    expect(await source.openPulls("product-identity")).toBeNull();
  });

  it("reports a label that the repository does not have", async () => {
    const { source } = sourceWith({
      "/labels/": { status: 404 },
    });

    expect(await source.hasLabel("product-identity")).toBe(false);
  });

  it("reports a label that the repository has", async () => {
    const { source } = sourceWith({
      "/labels/": { status: 200, body: { name: "product-identity" } },
    });

    expect(await source.hasLabel("product-identity")).toBe(true);
  });
});

describe("the reads of pull requests, merges and heads", () => {
  it("reads the oldest open pull request as the first one created", async () => {
    const { source, requested } = sourceWith({
      "is%3Apr+is%3Aopen": {
        status: 200,
        body: {
          total_count: 3,
          items: [{ created_at: "2026-12-17T10:00:00Z" }],
        },
      },
    });

    expect(await source.openPulls("product-identity")).toEqual({
      count: 3,
      oldestCreatedAt: "2026-12-17T10:00:00Z",
    });
    expect(requested[0]?.url).toContain("sort=created");
    expect(requested[0]?.url).toContain("order=asc");
  });

  it("answers no oldest pull request when none is open", async () => {
    const { source } = sourceWith({
      "is%3Apr+is%3Aopen": { status: 200, body: { total_count: 0, items: [] } },
    });

    expect(await source.openPulls("product-app-flags")).toEqual({
      count: 0,
      oldestCreatedAt: null,
    });
  });

  it("reads the time of the last merge of a label", async () => {
    const { source } = sourceWith({
      "is%3Apr+is%3Amerged": {
        status: 200,
        body: {
          total_count: 4,
          items: [{ pull_request: { merged_at: "2026-12-18T09:30:00Z" } }],
        },
      },
    });

    expect(await source.lastMergedAt("tier:now-1")).toBe(
      "2026-12-18T09:30:00Z",
    );
  });

  it("answers none for the last merge when no pull request with the label merged", async () => {
    const { source } = sourceWith({
      "is%3Apr+is%3Amerged": {
        status: 200,
        body: { total_count: 0, items: [] },
      },
    });

    expect(await source.lastMergedAt("product-app-flags")).toBe("none");
  });

  it("reads the head of a branch of another repository", async () => {
    const { source, requested } = sourceWith({
      "/repos/corekraft/undercurrent/commits/main": {
        status: 200,
        body: { sha: "c".repeat(40) },
      },
    });

    expect(await source.branchHead("corekraft/undercurrent", "main")).toBe(
      "c".repeat(40),
    );
    expect(requested[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("keeps the token out of every address it reads", async () => {
    const { source, requested } = sourceWith({
      "is%3Aissue": { status: 200, body: { total_count: 1 } },
    });

    await source.issueCount("tier:now-1");

    expect(requested.every((call) => !call.url.includes(TOKEN))).toBe(true);
  });
});
