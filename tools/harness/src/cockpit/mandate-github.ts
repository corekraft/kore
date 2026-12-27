import type { Fetch } from "./ingest.js";
import type { IssueCount, MandateSource, OpenPulls } from "./mandates.js";
import {
  countFailureOf,
  countsOf,
  countsQueryBody,
} from "./mandate-github-counts.js";
import {
  type MergedRead,
  mergedReadOf,
  nextPageOnce,
} from "./mandate-github-merged.js";
import { openPagesOf } from "./mandate-github-open.js";
import {
  type IssueLabels,
  type PullNode,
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
const MERGED_PAGE_LIMIT = 5;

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
  open: PullNode[] | null;
  merged: MergedRead | null;
  labelsReady: boolean;
}

export function githubMandateSourceOf(
  input: GithubMandateInput,
): MandateSource {
  const repo = input.repo ?? KORE_REPO;
  const warn = input.warn ?? (() => undefined);
  const reads = readsOf(input, repo, warn);
  const labels: IssueLabels = new Map();
  const learn = labelsLearnerOf(reads, labels);
  const snapshot = once(() => snapshotOf(reads, repo, warn, learn));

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
      const reply = await reads.get(`${API}/graphql`, {
        method: "POST",
        body: countsQueryBody(repo, label),
      });
      const counts = reply?.status === 200 ? countsOf(reply.body) : null;
      if (counts === null) {
        warn(countFailureOf(label, reply, repo));
        return null;
      }
      return counts;
    },

    async openPulls(label): Promise<OpenPulls | null> {
      const { open, labelsReady } = await snapshot();
      if (open === null || !labelsReady) {
        return null;
      }
      const pulls = pullsNaming(open, label, labels);
      return {
        count: pulls.length,
        oldestCreatedAt: earliestOf(pulls.map((pull) => pull.createdAt)),
      };
    },

    async lastMergedAt(label) {
      const { merged, labelsReady } = await snapshot();
      if (merged === null || !labelsReady) {
        return null;
      }
      return lastMergeOf(label, merged, {
        repo,
        labels,
        reads,
        learn,
        warn,
      });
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

  async function pullPage(
    qualifiers: string,
    what: string,
    after: string | null = null,
  ): Promise<PullPage | null> {
    const reply = await get(`${API}/graphql`, {
      method: "POST",
      body: pullSearchBody(repo, qualifiers, after),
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

  return { get, pullPage, labelsOf };
}

function labelsLearnerOf(
  reads: ReturnType<typeof readsOf>,
  labels: IssueLabels,
) {
  return async (pages: (PullPage | null)[]): Promise<boolean> => {
    const numbers = [
      ...new Set(
        pages.flatMap((page) =>
          page === null ? [] : page.pulls.flatMap((pull) => pull.issues),
        ),
      ),
    ].filter((number) => !labels.has(number));
    if (numbers.length === 0) {
      return true;
    }
    const read = await reads.labelsOf(numbers);
    if (read === null) {
      return false;
    }
    for (const [number, names] of read) {
      labels.set(number, names);
    }
    return true;
  };
}

async function snapshotOf(
  reads: ReturnType<typeof readsOf>,
  repo: string,
  warn: (line: string) => void,
  learn: (pages: (PullPage | null)[]) => Promise<boolean>,
): Promise<Snapshot> {
  const qualifiers = `is:merged merged:>=${sinceDate()} sort:updated-desc`;
  const what = `The open pull requests of ${repo}`;
  const read = await openPagesOf((openQualifiers, after) =>
    reads.pullPage(openQualifiers, what, after),
  );
  const first = await reads.pullPage(qualifiers, mergedWhatOf(repo));
  if (read === "no-cursor") {
    warn(
      `${what} could not be counted: GitHub reported a next page without an end cursor, so the reader cannot read it. Run the command again. If it repeats, check the query in tools/harness/src/cockpit/mandate-pulls.ts.`,
    );
  }
  if (read === "past-limit") {
    warn(
      `${what} run past five pages of 100, so their counts are unknown. The reader stops at five pages to keep within the GitHub rate limit. Close open pull requests, or change the page cap in tools/harness/src/cockpit/mandate-github-open.ts after a rate-limit check, then run the command again.`,
    );
  }
  const open = typeof read === "string" ? null : read;
  const labelsReady = await learn([...(open ?? []), first]);
  return {
    open: open === null ? null : open.flatMap((page) => page.pulls),
    merged: first === null ? null : mergedReadOf(first, qualifiers),
    labelsReady,
  };
}

interface MergeContext {
  repo: string;
  labels: IssueLabels;
  reads: ReturnType<typeof readsOf>;
  learn: (pages: (PullPage | null)[]) => Promise<boolean>;
  warn: (line: string) => void;
}

async function lastMergeOf(
  label: string,
  merged: MergedRead,
  context: MergeContext,
): Promise<string | null> {
  for (;;) {
    const pulls = merged.pages.flatMap((page) => page.pulls);
    const latest = latestOf(
      pullsNaming(pulls, label, context.labels).flatMap((pull) =>
        pull.mergedAt === null ? [] : [pull.mergedAt],
      ),
    );
    const last = merged.pages.at(-1);
    if (last === undefined || !last.hasNextPage) {
      return latest ?? "none";
    }
    if (reachesBack(latest, pulls)) {
      return latest;
    }
    if (last.endCursor === null) {
      context.warn(
        `The last merge of ${label} is unknown: GitHub reported a next page of merged pull requests without an end cursor, so the reader cannot read it. Run the command again. If it repeats, check the query in tools/harness/src/cockpit/mandate-github.ts.`,
      );
      return null;
    }
    if (merged.pages.length >= MERGED_PAGE_LIMIT) {
      context.warn(capWarningOf(label));
      return null;
    }
    const readPage = (after: string) =>
      context.reads.pullPage(
        merged.qualifiers,
        mergedWhatOf(context.repo),
        after,
      );
    if (
      !(await nextPageOnce(merged, last.endCursor, readPage, context.learn))
    ) {
      return null;
    }
  }
}

function mergedWhatOf(repo: string): string {
  return `The merged pull requests of ${repo} in the last 30 days`;
}

function capWarningOf(label: string): string {
  return `The last merge of ${label} is unknown: the merged pull requests of the last 30 days, read in five pages of 100, do not reach back to a merge of ${label}. The reader stops at five pages to keep within the GitHub rate limit. Change the page cap in tools/harness/src/cockpit/mandate-github.ts only after a rate-limit check, then run the command again.`;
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
