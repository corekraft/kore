import { vi } from "vitest";
import { asRecord, count, json, pages, when, type Raw } from "./github-gh.js";
import type { LedgerEvent } from "./schema.js";

export const REPO = "corekraft/kore";
export const T = "2026-02-10T12:00:00Z";
export const SINCE = "2026-01-01T03:00:00Z";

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

export function defaultRuns() {
  stubGhHelpers();
  vi.mocked(pages).mockResolvedValue([]);
  runs();
}

export const signal = (kind: string, id: string, occurredAt: string) =>
  ({
    id,
    source: "github",
    kind,
    occurredAt,
    schema: 1,
    recordedAt: occurredAt,
  }) as LedgerEvent;

export const run = (id: number, conclusion: string, attempt = 1) => ({
  id,
  conclusion,
  updated_at: T,
  run_attempt: attempt,
});

export const runsOf = (total: number) =>
  Array.from({ length: total }, (_, i) => run(i + 1, "success"));

export const RUN_PAGE = 100;
export const MAX_RUN_PAGES = 10;

export const checkPage = (page: number) =>
  `repos/corekraft/kore/actions/workflows/check.yml/runs?per_page=100&page=${page}&status=completed&event=push&branch=main&created=%3E%3D2026-01-01T03%3A00%3A00Z`;
export const NIGHTLY_PATH =
  "repos/corekraft/kore/actions/workflows/nightly.yml/runs?per_page=100&page=1&status=completed&event=schedule&created=%3E%3D2026-01-01T03%3A00%3A00Z";

export const pathsAsked = (part: string): string[] =>
  vi
    .mocked(json)
    .mock.calls.map((call) => call[2][1] ?? "")
    .filter((path) => path.includes(part));

export const listedPaths = () => pathsAsked("/actions/workflows/");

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
