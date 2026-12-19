import type { Fetch } from "./ingest.js";
import type { IssueCount, MandateSource, OpenPulls } from "./mandates.js";

const API = "https://api.github.com";
const KORE_REPO = "corekraft/kore";
const MERGE_WINDOW_MILLIS = 30 * 86_400_000;
const PULL_SEARCH = `query ($q: String!) {
  search(query: $q, type: ISSUE, first: 100) {
    pageInfo { hasNextPage }
    nodes { ... on PullRequest {
      createdAt mergedAt updatedAt
      closingIssuesReferences(first: 10) {
        nodes { labels(first: 20) { nodes { name } } }
      }
    } }
  }
}`;

export interface GithubMandateInput {
  token: string | undefined;
  fetch: Fetch;
  repo?: string;
}

interface Reply {
  status: number;
  body: unknown;
}

interface PullNode {
  createdAt: string;
  mergedAt: string | null;
  updatedAt: string;
  labels: string[];
}

interface PullPage {
  hasNextPage: boolean;
  pulls: PullNode[];
}

function readsOf(input: GithubMandateInput) {
  async function get(
    url: string,
    init: { method?: string; body?: string } = {},
  ): Promise<Reply | null> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
    };
    if (input.token !== undefined) {
      headers.Authorization = `Bearer ${input.token}`;
    }
    try {
      const response = await input.fetch(url, { ...init, headers });
      const body: unknown = await response.json().catch(() => null);
      return { status: response.status, body };
    } catch {
      return null;
    }
  }

  async function search(
    qualifiers: string,
    extra: Record<string, string> = {},
  ): Promise<Reply | null> {
    const query = new URLSearchParams({
      q: `repo:${input.repo ?? KORE_REPO} is:issue ${qualifiers}`,
      ...extra,
    });
    return get(`${API}/search/issues?${query.toString()}`);
  }

  async function pullPage(
    repo: string,
    qualifiers: string,
  ): Promise<PullPage | null> {
    const reply = await get(`${API}/graphql`, {
      method: "POST",
      body: JSON.stringify({
        query: PULL_SEARCH,
        variables: { q: `repo:${repo} is:pr ${qualifiers}` },
      }),
    });
    return reply?.status === 200 ? pageOf(reply.body) : null;
  }

  return { get, search, pullPage };
}

export function githubMandateSourceOf(
  input: GithubMandateInput,
): MandateSource {
  const repo = input.repo ?? KORE_REPO;
  const { get, search, pullPage } = readsOf(input);
  const openPage = once(() => pullPage(repo, "is:open"));
  const mergedPage = once(() =>
    pullPage(repo, `is:merged merged:>=${sinceDate()} sort:updated-desc`),
  );

  return {
    async hasLabel(label) {
      const reply = await get(
        `${API}/repos/${repo}/labels/${encodeURIComponent(label)}`,
      );
      if (reply === null) {
        return null;
      }
      if (reply.status === 404) {
        return false;
      }
      return reply.status === 200 ? true : null;
    },

    async issueCount(label): Promise<IssueCount | null> {
      const closed = await search(`is:closed label:"${label}"`, {
        per_page: "1",
      });
      const total = await search(`label:"${label}"`, { per_page: "1" });
      const closedCount = totalOf(closed);
      const totalCount = totalOf(total);
      return closedCount === null || totalCount === null
        ? null
        : { closed: closedCount, total: totalCount };
    },

    async openPulls(label): Promise<OpenPulls | null> {
      const page = await openPage();
      if (page === null || page.hasNextPage) {
        return null;
      }
      const pulls = pullsWith(page, label);
      return {
        count: pulls.length,
        oldestCreatedAt: earliestOf(pulls.map((pull) => pull.createdAt)),
      };
    },

    async lastMergedAt(label) {
      const page = await mergedPage();
      if (page === null) {
        return null;
      }
      const merges = pullsWith(page, label).flatMap((pull) =>
        pull.mergedAt === null ? [] : [pull.mergedAt],
      );
      const latest = latestOf(merges);
      if (page.hasNextPage && !reachesBack(latest, page.pulls)) {
        return null;
      }
      return latest ?? "none";
    },

    async branchHead(branchRepo, branch) {
      const reply = await get(
        `${API}/repos/${branchRepo}/commits/${encodeURIComponent(branch)}`,
      );
      return reply?.status === 200 ? shaOf(reply.body) : null;
    },
  };
}

function once<T>(read: () => Promise<T>): () => Promise<T> {
  let value: Promise<T> | undefined;
  return () => {
    value ??= read();
    return value;
  };
}

function sinceDate(): string {
  return new Date(Date.now() - MERGE_WINDOW_MILLIS).toISOString().slice(0, 10);
}

function pullsWith(page: PullPage, label: string): PullNode[] {
  return page.pulls.filter((pull) => pull.labels.includes(label));
}

function reachesBack(latest: string | null, pulls: PullNode[]): boolean {
  const oldestUpdate = earliestOf(pulls.map((pull) => pull.updatedAt));
  return latest !== null && oldestUpdate !== null && latest >= oldestUpdate;
}

function earliestOf(dates: string[]): string | null {
  return [...dates].sort()[0] ?? null;
}

function latestOf(dates: string[]): string | null {
  return [...dates].sort().reverse()[0] ?? null;
}

function pageOf(body: unknown): PullPage | null {
  if (!isRecord(body) || body.errors !== undefined) {
    return null;
  }
  const search = isRecord(body.data) ? body.data.search : undefined;
  if (!isRecord(search) || !isRecord(search.pageInfo)) {
    return null;
  }
  const pulls: PullNode[] = [];
  for (const node of nodesOf(search)) {
    const pull = pullOf(node);
    if (pull === null) {
      return null;
    }
    pulls.push(pull);
  }
  const hasNextPage = search.pageInfo.hasNextPage;
  return typeof hasNextPage === "boolean" ? { hasNextPage, pulls } : null;
}

function pullOf(node: unknown): PullNode | null {
  if (!isRecord(node)) {
    return null;
  }
  const { createdAt, mergedAt, updatedAt } = node;
  if (
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string" ||
    (mergedAt !== null && typeof mergedAt !== "string")
  ) {
    return null;
  }
  const labels = nodesOf(node.closingIssuesReferences)
    .flatMap((issue) => nodesOf(isRecord(issue) ? issue.labels : undefined))
    .flatMap((label) => (isRecord(label) ? [label.name] : []))
    .filter((name): name is string => typeof name === "string");
  return { createdAt, mergedAt, updatedAt, labels };
}

function nodesOf(value: unknown): unknown[] {
  return isRecord(value) && Array.isArray(value.nodes) ? value.nodes : [];
}

function totalOf(reply: Reply | null): number | null {
  if (reply?.status !== 200 || !isRecord(reply.body)) {
    return null;
  }
  return typeof reply.body.total_count === "number"
    ? reply.body.total_count
    : null;
}

function shaOf(body: unknown): string | null {
  return isRecord(body) && typeof body.sha === "string" ? body.sha : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
