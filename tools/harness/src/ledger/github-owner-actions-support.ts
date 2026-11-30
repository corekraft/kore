// Fakes and data for the github-owner-actions unit specs: the helpers of github-gh.ts stubbed to
// what they promise, and GitHub's listings answered through the mocked pagesUpTo and json. Only
// those specs use them, so they stay beside them (ADR 0098). No unit is imported here.
import { vi } from "vitest";
import {
  asRecord,
  count,
  json,
  pagesUpTo,
  when,
  type Raw,
} from "./github-gh.js";

export const REPO = "corekraft/kore";
export const OWNER = "junners";

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null;

/** The helpers, stubbed to what they promise: records, present times and whole counts. */
export function stubGhHelpers() {
  vi.mocked(asRecord).mockImplementation((value) =>
    isRaw(value) ? value : {},
  );
  vi.mocked(when).mockImplementation((value) =>
    typeof value === "string" ? value : undefined,
  );
  vi.mocked(count).mockImplementation((value) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 1
      ? value
      : undefined,
  );
}

/** One page of the pull request search as `gh api graphql` prints it. */
export interface PrPage {
  nodes: Raw[];
  /** The pull requests the search counts in the whole window; the nodes' count when unset. */
  issueCount?: number;
  /** The cursor of the next page; unset on the last. */
  next?: string;
}

const searchAnswer = ({ nodes, issueCount = nodes.length, next }: PrPage) => ({
  data: {
    search: {
      issueCount,
      pageInfo:
        next === undefined
          ? { hasNextPage: false, endCursor: null }
          : { hasNextPage: true, endCursor: next },
      nodes,
    },
  },
});

/** The pull request search's pages, answered in order by the mocked json; a string is a failed call. */
export function prPages(...pages: (PrPage | string)[]) {
  const mocked = vi.mocked(json);
  mocked.mockReset();
  for (const page of pages) {
    mocked.mockResolvedValueOnce(
      typeof page === "string" ? page : searchAnswer(page),
    );
  }
}

export interface Listings {
  comments?: Raw[] | string;
  events?: Raw[] | string;
  /** The pull requests of a one-page search, or the message of its failed call. */
  prs?: Raw[] | string;
  /** The warning `pagesUpTo` gives with a listing that ran past its bound. */
  commentsWarning?: string;
  eventsWarning?: string;
}

/** GitHub's three listings: comments and events through `pagesUpTo`, pull requests through one search page. */
export function listings({
  comments = [],
  events = [],
  prs = [],
  commentsWarning,
  eventsWarning,
}: Listings) {
  const read = (entries: Raw[] | string, warning?: string) =>
    typeof entries === "string"
      ? entries
      : { entries, ...(warning === undefined ? {} : { warning }) };
  vi.mocked(pagesUpTo).mockImplementation((_runner, what) =>
    Promise.resolve(
      what === "api issues/comments"
        ? read(comments, commentsWarning)
        : read(events, eventsWarning),
    ),
  );
  prPages(typeof prs === "string" ? prs : { nodes: prs });
}

export const comment = (login: string, id = 5) => ({
  id,
  user: { login },
  created_at: "2026-01-02T03:00:00Z",
  issue_url: "https://api.github.com/repos/corekraft/kore/issues/7",
});

/** A pull request search node with its reviews, each by the login given, newest last. */
export const pr = (
  number: number,
  logins: string[] = [],
  totalCount = logins.length,
) => ({
  number,
  updatedAt: "2026-01-05T00:00:00Z",
  reviews: {
    totalCount,
    nodes: logins.map((login, i) => ({
      id: `PRR_${number}_${i}`,
      author: { login },
      submittedAt: "2026-01-04T00:00:00Z",
    })),
  },
});
