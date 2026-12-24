import { vi } from "vitest";
import type { CommentFilter } from "./github-owner-actions.js";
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
export const KEEP_ALL: CommentFilter = (comments) => comments;

const isRaw = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null;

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

export interface PrPage {
  nodes: Raw[];
  issueCount?: number;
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
  prs?: Raw[] | string;
  commentsWarning?: string;
  eventsWarning?: string;
}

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
