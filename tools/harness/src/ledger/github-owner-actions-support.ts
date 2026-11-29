// Fakes and data for the github-owner-actions unit specs: the helpers of github-gh.ts stubbed to
// what they promise, and GitHub's listings answered through the mocked pagesUpTo and list. Only
// those specs use them, so they stay beside them (ADR 0098). No unit is imported here.
import { vi } from "vitest";
import {
  asRecord,
  count,
  list,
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

export interface Listings {
  comments?: Raw[] | string;
  events?: Raw[] | string;
  prs?: Raw[] | string;
  /** The warning `pagesUpTo` gives with a listing that ran past its bound. */
  commentsWarning?: string;
  eventsWarning?: string;
}

/** GitHub's three listings: comments and events through `pagesUpTo`, pull requests through `list`. */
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
  vi.mocked(list).mockResolvedValue(prs);
}

export const comment = (login: string, id = 5) => ({
  id,
  user: { login },
  created_at: "2026-01-02T03:00:00Z",
  issue_url: "https://api.github.com/repos/corekraft/kore/issues/7",
});
