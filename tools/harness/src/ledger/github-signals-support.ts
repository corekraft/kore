// Fakes and data for the github-signals unit spec: the helpers of github-gh.ts
// stubbed to what they promise, the mocks' defaults, the CI listings, and what
// a poll should record for them. Only that spec uses them, so they stay beside
// it (ADR 0098). No unit is imported here.
import { vi } from "vitest";
import { asRecord, count, json, pages, when, type Raw } from "./github-gh.js";
import { fromActions } from "./github-owner-actions.js";
import { decisionIssues, fromOverturns } from "./github-overturns.js";
import { acquire } from "./poll-lock.js";
import { heldLock } from "./github-poll-support.js";
import type { EventInput, LedgerEvent } from "./schema.js";

export const REPO = "corekraft/kore";
export const OWNER = "junners";
export const T = "2026-02-10T12:00:00Z";

/** The helpers, stubbed to what they promise: records, present times and whole counts. */
export function stubGhHelpers() {
  vi.mocked(asRecord).mockImplementation((value) =>
    typeof value === "object" && value !== null ? (value as Raw) : {},
  );
  vi.mocked(when).mockImplementation((value) =>
    typeof value === "string" ? value : undefined,
  );
  vi.mocked(count).mockImplementation((value) =>
    Number.isSafeInteger(value) && (value as number) >= 1
      ? (value as number)
      : undefined,
  );
}

/** Every listing empty, the lock free, and the helpers stubbed: the defaults each spec starts from. */
export function defaultSignals() {
  stubGhHelpers();
  vi.mocked(acquire).mockResolvedValue(heldLock());
  vi.mocked(pages).mockResolvedValue([]);
  runs();
  vi.mocked(fromActions).mockResolvedValue({ events: [], warnings: [] });
  vi.mocked(fromOverturns).mockResolvedValue([]);
  vi.mocked(decisionIssues).mockReturnValue([]);
}

/** A recorded GitHub event of `kind`, as the ledger would hold it. */
export const signal = (kind: string, id: string, occurredAt: string) =>
  ({
    id,
    source: "github",
    kind,
    occurredAt,
    schema: 1,
    recordedAt: occurredAt,
  }) as LedgerEvent;

/** A check run as the runs API lists it: id, conclusion, updated_at and run_attempt. */
export const run = (id: number, conclusion: string, attempt = 1) => ({
  id,
  conclusion,
  updated_at: T,
  run_attempt: attempt,
});

/** `total` successful check runs, numbered from 1. */
export const runsOf = (total: number) =>
  Array.from({ length: total }, (_, i) => run(i + 1, "success"));

/** The runs the unit asks GitHub for in one page: the runs API's own page size. */
export const RUN_PAGE = 100;
/** The pages the unit reads a workflow's runs through before it refuses; the unit's MAX_RUN_PAGES, which reaches GitHub's 1000-run cap. */
export const MAX_RUN_PAGES = 10;

/** Page `page` of the check workflow's runs on main (pushed), created since 2026-01-01T03:00:00Z. */
export const checkPage = (page: number) =>
  `repos/corekraft/kore/actions/workflows/check.yml/runs?per_page=100&page=${page}&status=completed&event=push&branch=main&created=%3E%3D2026-01-01T03%3A00%3A00Z`;
/** Page one of the nightly workflow's runs (scheduled), created since the same time. */
export const NIGHTLY_PATH =
  "repos/corekraft/kore/actions/workflows/nightly.yml/runs?per_page=100&page=1&status=completed&event=schedule&created=%3E%3D2026-01-01T03%3A00%3A00Z";

/** The paths a poll asked GitHub for through `json`, in order, that contain `part`. */
export const pathsAsked = (part: string): string[] =>
  vi
    .mocked(json)
    .mock.calls.map((call) => call[2][1] ?? "")
    .filter((path) => path.includes(part));

/** The workflow run listing paths a poll asked for, in order. */
export const listedPaths = () => pathsAsked("/actions/workflows/");

/**
 * The CI listings by workflow file, split into the pages the runs API answers
 * (page is the query's page, RUN_PAGE to a page), and the first attempt of a
 * re-run as the attempts API answers it. Any other path is empty.
 */
export function runs(
  check: Raw[] = [],
  nightly: Raw[] = [],
  attempt: unknown = {},
) {
  vi.mocked(json).mockImplementation((_runner, _what, args) => {
    const path = args[1] ?? "";
    if (path.includes("/attempts/")) {
      return Promise.resolve(attempt);
    }
    const found = /workflows\/([^/]+)\/runs\?(.*)$/.exec(path);
    const file = found?.[1] ?? "";
    const all = file === "check.yml" ? check : nightly;
    const page = Number(new URLSearchParams(found?.[2] ?? "").get("page"));
    return Promise.resolve({
      total_count: all.length,
      workflow_runs: all.slice((page - 1) * RUN_PAGE, page * RUN_PAGE),
    });
  });
}

/** What a poll records for passing run 7 and failing run 8 on main. */
export const CI_RECORDS = [
  {
    id: "github:ci.main:7",
    source: "github",
    kind: "ci.main",
    occurredAt: T,
    outcome: "success",
  },
  {
    id: "github:ci.main:8",
    source: "github",
    kind: "ci.main",
    occurredAt: T,
    outcome: "failure",
  },
];

/** Commits on main: two reverts (by subject, by body) and one that is not. */
export const REVERT_COMMITS = [
  {
    sha: "abc1234",
    commit: { message: 'Revert "feat: x"', committer: { date: T } },
  },
  {
    sha: "def5678",
    commit: {
      message: "fix\n\nThis reverts commit 1234567.",
      committer: { date: T },
    },
  },
  { sha: "0123456", commit: { message: "feat: y", committer: { date: T } } },
];

/** The owner's comment 5, and their review 6 a day later, as fromActions returns them. */
export const OWNER_ACTIONS: EventInput[] = [
  {
    id: "github:owner.action:comment:5",
    source: "github",
    kind: "owner.action",
    occurredAt: T,
    number: 7,
  },
  {
    id: "github:owner.action:review:6",
    source: "github",
    kind: "owner.action",
    occurredAt: "2026-02-11T00:00:00Z",
    number: 7,
  },
];
