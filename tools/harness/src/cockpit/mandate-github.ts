import type { Fetch } from "./ingest.js";
import type { IssueCount, MandateSource, OpenPulls } from "./mandates.js";

const API = "https://api.github.com";
const KORE_REPO = "corekraft/kore";

export interface GithubMandateInput {
  token: string | undefined;
  fetch: Fetch;
  repo?: string;
}

interface Reply {
  status: number;
  body: unknown;
}

function readsOf(input: GithubMandateInput) {
  async function get(url: string): Promise<Reply | null> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
    };
    if (input.token !== undefined) {
      headers.Authorization = `Bearer ${input.token}`;
    }
    try {
      const response = await input.fetch(url, { headers });
      const body: unknown = await response.json().catch(() => null);
      return { status: response.status, body };
    } catch {
      return null;
    }
  }

  async function search(
    kind: "issue" | "pr",
    qualifiers: string,
    extra: Record<string, string> = {},
  ): Promise<Reply | null> {
    const query = new URLSearchParams({
      q: `repo:${input.repo ?? KORE_REPO} is:${kind} ${qualifiers}`,
      ...extra,
    });
    return get(`${API}/search/issues?${query.toString()}`);
  }

  return { get, search };
}

export function githubMandateSourceOf(
  input: GithubMandateInput,
): MandateSource {
  const repo = input.repo ?? KORE_REPO;
  const { get, search } = readsOf(input);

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
      const closed = await search("issue", `is:closed label:"${label}"`, {
        per_page: "1",
      });
      const total = await search("issue", `label:"${label}"`, {
        per_page: "1",
      });
      const closedCount = totalOf(closed);
      const totalCount = totalOf(total);
      return closedCount === null || totalCount === null
        ? null
        : { closed: closedCount, total: totalCount };
    },

    async openPulls(label): Promise<OpenPulls | null> {
      const reply = await search("pr", `is:open label:"${label}"`, {
        sort: "created",
        order: "asc",
        per_page: "1",
      });
      const count = totalOf(reply);
      if (count === null || reply === null) {
        return null;
      }
      return { count, oldestCreatedAt: firstItemField(reply, "created_at") };
    },

    async lastMergedAt(label) {
      const reply = await search("pr", `is:merged label:"${label}"`, {
        sort: "updated",
        order: "desc",
        per_page: "1",
      });
      const count = totalOf(reply);
      if (count === null) {
        return null;
      }
      if (count === 0) {
        return "none";
      }
      return firstItemPull(reply);
    },

    async branchHead(branchRepo, branch) {
      const reply = await get(
        `${API}/repos/${branchRepo}/commits/${encodeURIComponent(branch)}`,
      );
      return reply?.status === 200 ? shaOf(reply.body) : null;
    },
  };
}

function totalOf(reply: Reply | null): number | null {
  if (reply?.status !== 200 || !isRecord(reply.body)) {
    return null;
  }
  return typeof reply.body.total_count === "number"
    ? reply.body.total_count
    : null;
}

function firstItemField(reply: Reply, field: string): string | null {
  const item = firstItem(reply);
  const value = item?.[field];
  return typeof value === "string" ? value : null;
}

function firstItemPull(reply: Reply | null): string | null {
  const item = firstItem(reply);
  const pull = item?.pull_request;
  if (!isRecord(pull) || typeof pull.merged_at !== "string") {
    return null;
  }
  return pull.merged_at;
}

function firstItem(reply: Reply | null): Record<string, unknown> | undefined {
  if (reply?.status !== 200 || !isRecord(reply.body)) {
    return undefined;
  }
  const items = reply.body.items;
  const first: unknown = Array.isArray(items) ? items[0] : undefined;
  return isRecord(first) ? first : undefined;
}

function shaOf(body: unknown): string | null {
  return isRecord(body) && typeof body.sha === "string" ? body.sha : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
