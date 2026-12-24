import type { Fetch } from "./ingest.js";
import { githubMandateSourceOf } from "./mandate-github.js";

export const TOKEN = "read-token-for-test";
export const OPEN_PULLS = "is:pr is:open";
export const MERGED_PULLS = "is:pr is:merged";
export const ISSUE_LABELS = "issue(number:";

export interface Reply {
  status: number;
  body?: unknown;
}

export interface Call {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export function fetchFixture(replies: Record<string, Reply>): {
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

export function sourceWith(replies: Record<string, Reply>) {
  const fixture = fetchFixture(replies);
  const warnings: string[] = [];
  return {
    source: githubMandateSourceOf({
      token: TOKEN,
      fetch: fixture.fetch,
      warn: (line) => warnings.push(line),
    }),
    requested: fixture.requested,
    warnings,
  };
}

interface PullDates {
  createdAt?: string;
  mergedAt?: string | null;
  updatedAt?: string;
}

export function pullNode(body: string, dates: PullDates = {}) {
  return {
    body,
    createdAt: dates.createdAt ?? "2026-12-17T10:00:00Z",
    mergedAt: dates.mergedAt ?? null,
    updatedAt: dates.updatedAt ?? "2026-12-17T10:00:00Z",
  };
}

export function searchReply(
  nodes: unknown[],
  hasNextPage = false,
  endCursor: string | null = "cursor-next",
): Reply {
  return {
    status: 200,
    body: {
      data: { search: { pageInfo: { hasNextPage, endCursor }, nodes } },
    },
  };
}

export function issuesReply(labelsByIssue: Record<number, string[]>): Reply {
  const repository = Object.fromEntries(
    Object.entries(labelsByIssue).map(([number, labels]) => [
      `i${number}`,
      { labels: { nodes: labels.map((name) => ({ name })) } },
    ]),
  );
  return { status: 200, body: { data: { repository } } };
}
