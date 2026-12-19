import { describe, expect, it } from "vitest";
import { githubMandateSourceOf } from "./mandate-github.js";
import type { Fetch } from "./ingest.js";

const TOKEN = "read-token-for-test";

interface Reply {
  status: number;
  body?: unknown;
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: string;
}

function fetchFixture(replies: Record<string, Reply>): {
  fetch: Fetch;
  requested: Call[];
} {
  const requested: Call[] = [];
  const fetch: Fetch = async (input, init) => {
    const url = input.toString();
    const body = typeof init?.body === "string" ? init.body : "";
    requested.push({
      url,
      headers: { ...(init?.headers as Record<string, string>) },
      body,
    });
    const key = Object.keys(replies).find((pattern) =>
      `${url} ${body}`.includes(pattern),
    );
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

interface PullDates {
  createdAt?: string;
  mergedAt?: string | null;
  updatedAt?: string;
}

function pullNode(closingLabels: string[], dates: PullDates = {}) {
  return {
    createdAt: dates.createdAt ?? "2026-12-17T10:00:00Z",
    mergedAt: dates.mergedAt ?? null,
    updatedAt: dates.updatedAt ?? "2026-12-17T10:00:00Z",
    closingIssuesReferences: {
      nodes: [{ labels: { nodes: closingLabels.map((name) => ({ name })) } }],
    },
  };
}

function searchReply(nodes: unknown[], hasNextPage = false): Reply {
  return {
    status: 200,
    body: { data: { search: { pageInfo: { hasNextPage }, nodes } } },
  };
}

const OPEN_PULLS = "is:pr is:open";
const MERGED_PULLS = "is:pr is:merged";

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
  it("counts an open pull request under the label of the issue it closes", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: {
        ...searchReply([
          pullNode(["tier:now-3"], { createdAt: "2026-12-18T10:00:00Z" }),
          pullNode(["tier:now-1"], { createdAt: "2026-12-17T10:00:00Z" }),
          pullNode(["tier:now-3"], { createdAt: "2026-12-16T10:00:00Z" }),
        ]),
      },
    });

    expect(await source.openPulls("tier:now-3")).toEqual({
      count: 2,
      oldestCreatedAt: "2026-12-16T10:00:00Z",
    });
  });

  it("asks GitHub once for the open pull requests of every label", async () => {
    const { source, requested } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode(["tier:now-3"])]) },
    });

    await source.openPulls("tier:now-3");
    await source.openPulls("tier:now-1");

    expect(
      requested.filter((call) => call.url.endsWith("/graphql")),
    ).toHaveLength(1);
  });

  it("answers unknown for open pull requests when they span more than one page", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode(["tier:now-3"])], true) },
    });

    expect(await source.openPulls("tier:now-3")).toBeNull();
  });

  it("answers no oldest pull request when no open pull request closes a label of that name", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: { ...searchReply([pullNode(["tier:now-1"])]) },
    });

    expect(await source.openPulls("product-app-flags")).toEqual({
      count: 0,
      oldestCreatedAt: null,
    });
  });

  it("answers unknown when GitHub returns errors for the search", async () => {
    const { source } = sourceWith({
      [OPEN_PULLS]: {
        status: 200,
        body: { errors: [{ message: "Something went wrong" }] },
      },
    });

    expect(await source.openPulls("tier:now-3")).toBeNull();
  });
});

describe("the reads of merges", () => {
  it("reads the last merge of a label through the issue that the pull request closes", async () => {
    const { source, requested } = sourceWith({
      [MERGED_PULLS]: {
        ...searchReply([
          pullNode(["tier:now-2"], {
            mergedAt: "2026-12-18T11:00:00Z",
            updatedAt: "2026-12-18T11:00:00Z",
          }),
          pullNode(["tier:now-1"], {
            mergedAt: "2026-12-18T09:30:00Z",
            updatedAt: "2026-12-18T09:30:00Z",
          }),
        ]),
      },
    });

    expect(await source.lastMergedAt("tier:now-1")).toBe(
      "2026-12-18T09:30:00Z",
    );
    const merged = requested.find((call) => call.body.includes(MERGED_PULLS));
    expect(merged?.body).toContain("merged:>=");
  });

  it("answers none for the last merge when no pull request in the last 30 days closed a label of that name", async () => {
    const { source } = sourceWith({
      [MERGED_PULLS]: { ...searchReply([]) },
    });

    expect(await source.lastMergedAt("product-app-flags")).toBe("none");
  });

  it("answers unknown for the last merge when a page the search did not return could hold a later merge", async () => {
    const { source } = sourceWith({
      [MERGED_PULLS]: {
        ...searchReply(
          [
            pullNode(["tier:now-1"], {
              mergedAt: "2026-12-10T12:00:00Z",
              updatedAt: "2026-12-11T00:00:00Z",
            }),
          ],
          true,
        ),
      },
    });

    expect(await source.lastMergedAt("tier:now-1")).toBeNull();
  });
});

describe("the reads of heads and the token", () => {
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
