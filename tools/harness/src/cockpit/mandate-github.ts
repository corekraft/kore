import type { Fetch } from "./ingest.js";
import type { IssueCount, MandateSource, OpenPulls } from "./mandates.js";
import {
  type IssueLabels,
  type PullPage,
  earliestOf,
  isRecord,
  labelsByIssueOf,
  labelsQueryBody,
  latestOf,
  pageOf,
  pullSearchBody,
  pullsNaming,
  reachesBack,
} from "./mandate-pulls.js";

const API = "https://api.github.com";
const KORE_REPO = "corekraft/kore";
const MERGE_WINDOW_MILLIS = 30 * 86_400_000;

export interface GithubMandateInput {
  token: string | undefined;
  fetch: Fetch;
  repo?: string;
  warn?: (line: string) => void;
}

interface Reply {
  status: number;
  body: unknown;
}

interface Snapshot {
  open: PullPage | null;
  merged: PullPage | null;
  labels: IssueLabels | null;
}

export function githubMandateSourceOf(
  input: GithubMandateInput,
): MandateSource {
  const repo = input.repo ?? KORE_REPO;
  const warn = input.warn ?? (() => undefined);
  const reads = readsOf(input, repo, warn);
  const snapshot = once(() => snapshotOf(reads, repo, warn));

  return {
    async hasLabel(label) {
      const reply = await reads.get(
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
      const closed = await reads.search(`is:closed label:"${label}"`, {
        per_page: "1",
      });
      const total = await reads.search(`label:"${label}"`, { per_page: "1" });
      const closedCount = countOf(closed);
      const totalCount = countOf(total);
      return closedCount === null || totalCount === null
        ? null
        : { closed: closedCount, total: totalCount };
    },

    async openPulls(label): Promise<OpenPulls | null> {
      const { open, labels } = await snapshot();
      if (open === null || labels === null || open.hasNextPage) {
        return null;
      }
      const pulls = pullsNaming(open.pulls, label, labels);
      return {
        count: pulls.length,
        oldestCreatedAt: earliestOf(pulls.map((pull) => pull.createdAt)),
      };
    },

    async lastMergedAt(label) {
      const { merged, labels } = await snapshot();
      if (merged === null || labels === null) {
        return null;
      }
      const merges = pullsNaming(merged.pulls, label, labels).flatMap((pull) =>
        pull.mergedAt === null ? [] : [pull.mergedAt],
      );
      const latest = latestOf(merges);
      if (merged.hasNextPage && !reachesBack(latest, merged.pulls)) {
        warn(
          `The last merge of ${label} is unknown: the first page of 100 merged pull requests of the last 30 days does not reach back to a merge of ${label}. Make the reader in tools/harness/src/cockpit/mandate-github.ts read more pages, then run the command again.`,
        );
        return null;
      }
      return latest ?? "none";
    },

    async branchHead(branchRepo, branch) {
      const reply = await reads.get(
        `${API}/repos/${branchRepo}/commits/${encodeURIComponent(branch)}`,
      );
      return reply?.status === 200 ? shaOf(reply.body) : null;
    },
  };
}

function readsOf(
  input: GithubMandateInput,
  repo: string,
  warn: (line: string) => void,
) {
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
      q: `repo:${repo} is:issue ${qualifiers}`,
      ...extra,
    });
    return get(`${API}/search/issues?${query.toString()}`);
  }

  async function pullPage(
    qualifiers: string,
    what: string,
  ): Promise<PullPage | null> {
    const reply = await get(`${API}/graphql`, {
      method: "POST",
      body: pullSearchBody(repo, qualifiers),
    });
    const page = reply?.status === 200 ? pageOf(reply.body, repo) : null;
    if (page === null) {
      warn(failureOf(what, reply, repo));
    }
    return page;
  }

  async function labelsOf(numbers: number[]): Promise<IssueLabels | null> {
    const what = "The labels of the issues that the pull requests name";
    const reply = await get(`${API}/graphql`, {
      method: "POST",
      body: labelsQueryBody(repo, numbers),
    });
    const labels =
      reply?.status === 200 ? labelsByIssueOf(reply.body, numbers) : null;
    if (labels === null) {
      warn(failureOf(what, reply, repo));
    }
    return labels;
  }

  return { get, search, pullPage, labelsOf };
}

async function snapshotOf(
  reads: ReturnType<typeof readsOf>,
  repo: string,
  warn: (line: string) => void,
): Promise<Snapshot> {
  const open = await reads.pullPage(
    "is:open",
    `The open pull requests of ${repo}`,
  );
  const merged = await reads.pullPage(
    `is:merged merged:>=${sinceDate()} sort:updated-desc`,
    `The merged pull requests of ${repo} in the last 30 days`,
  );
  if (open?.hasNextPage === true) {
    warn(
      `The open pull requests of ${repo} run past the first page of 100, so their counts are unknown. Close open pull requests until fewer than 100 are open, or make the reader in tools/harness/src/cockpit/mandate-github.ts read more pages, then run the command again.`,
    );
  }
  const numbers = [
    ...new Set(
      [...(open?.pulls ?? []), ...(merged?.pulls ?? [])].flatMap(
        (pull) => pull.issues,
      ),
    ),
  ];
  const labels =
    numbers.length === 0
      ? new Map<number, string[]>()
      : await reads.labelsOf(numbers);
  return { open, merged, labels };
}

function failureOf(what: string, reply: Reply | null, repo: string): string {
  if (reply === null) {
    return `${what} could not be read: the request to GitHub failed. Check the network from this host, then run the command again.`;
  }
  if (reply.status !== 200) {
    return `${what} could not be read: GitHub answered ${reply.status}. Check that GITHUB_TOKEN can read ${repo}, then run the command again.`;
  }
  return `${what} could not be read: GitHub returned an error in its answer. Run the command again. If it repeats, check the query in tools/harness/src/cockpit/mandate-github.ts.`;
}

function countOf(reply: Reply | null): number | null {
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
