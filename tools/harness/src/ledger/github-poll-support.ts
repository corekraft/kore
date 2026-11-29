// Fakes and data for the github-poll unit spec: what `gh` answers, the lock a
// poll holds, a recorded event, the canned GitHub items, and what a poll
// should record for them. Only that spec uses them, so they stay beside it
// (ADR 0098). No unit is imported here.
import { vi } from "vitest";
import { failed, ok, type FakeRunner } from "./ledger-support.js";
import type { LedgerEvent } from "./schema.js";

/** What `gh` answers: a list per call, the events one page at a time, or a failure. */
export interface Gh {
  issues?: unknown;
  prs?: unknown;
  events?: unknown[][];
  /** The readiness search's answer, or a string printed as it is. */
  ready?: unknown;
  /** The timeline of every candidate issue, one array per page. */
  timeline?: unknown[][];
  /** The blockers of every candidate issue, as the blocked_by dependencies API lists them. */
  blockers?: unknown;
  failure?: { code: number; stderr: string };
  rateLimit?: string;
}

/** An issue search with no open issue labelled ready-for-agent. */
const NO_READY_ISSUES = JSON.stringify({
  data: {
    search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
  },
});

/** A string is printed as it is, anything else as JSON; a missing value prints the fallback. */
const printed = (value: unknown, fallback: string): string => {
  if (typeof value === "string") {
    return value;
  }
  return value === undefined || value === null
    ? fallback
    : JSON.stringify(value);
};

/** The text `gh` prints for one call, by its arguments. */
function answer(gh: Gh, args: readonly string[]): string {
  const text = args.join(" ");
  const page = Number(/&page=(\d+)/.exec(text)?.[1] ?? "1");
  if (text.includes("rate_limit")) {
    return gh.rateLimit ?? "{}";
  }
  if (text.includes("graphql")) {
    return printed(gh.ready, NO_READY_ISSUES);
  }
  if (text.includes("/timeline")) {
    return JSON.stringify(gh.timeline?.[page - 1] ?? []);
  }
  if (text.includes("/dependencies/blocked_by")) {
    return printed(gh.blockers, "[]");
  }
  if (args[0] === "issue" || args[0] === "pr") {
    return printed(args[0] === "issue" ? gh.issues : gh.prs, "[]");
  }
  return JSON.stringify(gh.events?.[page - 1] ?? []);
}

/** Answers each `gh` call the way GitHub does, by the arguments; a string is printed as it is. */
export function answerGh(runner: FakeRunner, gh: Gh) {
  runner.run.mockImplementation((_command, args) => {
    const isRateLimit = args.join(" ").includes("rate_limit");
    if (gh.failure !== undefined && !isRateLimit) {
      return Promise.resolve(failed(gh.failure.code, gh.failure.stderr));
    }
    return Promise.resolve(ok(answer(gh, args)));
  });
}

/** A lock this poll can hold; the tests read its refresh and release calls. */
export function heldLock() {
  return {
    ok: true as const,
    refresh: vi.fn(() => Promise.resolve()),
    release: vi.fn(() => Promise.resolve()),
  };
}

/** A ledger event already recorded, for the dedupe and the `since` default. */
export const known = (id: string, occurredAt: string) =>
  ({
    id,
    source: "github",
    kind: "issue.opened",
    occurredAt,
    schema: 1,
    recordedAt: occurredAt,
  }) as LedgerEvent;

/** Canned GitHub items. Titles and bodies are included on purpose: they must never be recorded. */
export const ISSUE = {
  number: 7,
  createdAt: "2026-01-05T00:00:00Z",
  closedAt: "2026-01-09T00:00:00Z",
  title: "secret title",
  body: "secret body",
};

export const PR = {
  number: 9,
  createdAt: "2026-01-06T00:00:00Z",
  mergedAt: "2026-01-08T00:00:00Z",
  closingIssuesReferences: [{ number: 7 }],
  title: "secret title",
  body: "secret body",
};

/** The `record` calls a poll makes for ISSUE: opened, then closed. */
export const ISSUE_CALLS = [
  [
    {
      id: "github:issue.opened:7",
      source: "github",
      kind: "issue.opened",
      occurredAt: "2026-01-05T00:00:00Z",
      number: 7,
    },
  ],
  [
    {
      id: "github:issue.closed:7",
      source: "github",
      kind: "issue.closed",
      occurredAt: "2026-01-09T00:00:00Z",
      number: 7,
    },
  ],
];

/** The `record` calls a poll makes for PR: opened, then merged, under the issue it closes. */
export const PR_CALLS = [
  [
    {
      id: "github:pr.opened:9",
      source: "github",
      kind: "pr.opened",
      occurredAt: "2026-01-06T00:00:00Z",
      number: 9,
      idea: "#7",
    },
  ],
  [
    {
      id: "github:pr.merged:9",
      source: "github",
      kind: "pr.merged",
      occurredAt: "2026-01-08T00:00:00Z",
      number: 9,
      idea: "#7",
      openedAt: "2026-01-06T00:00:00Z",
    },
  ],
];

/** The label event a poll records from `LABEL_EVENT`. */
export const LABEL_EVENT = [
  [
    {
      id: 4,
      event: "labeled",
      created_at: "2026-01-07T00:00:00Z",
      label: { name: "bug" },
      issue: { number: 7 },
    },
  ],
];

export const LABEL_CALLS = [
  [
    {
      id: "github:issue.labelled:4",
      source: "github",
      kind: "issue.labelled",
      occurredAt: "2026-01-07T00:00:00Z",
      number: 7,
      label: "bug",
    },
  ],
];

/** A label removal from the timeline, the event the poll records as issue.unlabelled. */
export const UNLABEL_EVENT = [
  [
    {
      id: 5,
      event: "unlabeled",
      created_at: "2026-01-08T00:00:00Z",
      label: { name: "ready-for-agent" },
      issue: { number: 7 },
    },
  ],
];

export const UNLABEL_CALLS = [
  [
    {
      id: "github:issue.unlabelled:5",
      source: "github",
      kind: "issue.unlabelled",
      occurredAt: "2026-01-08T00:00:00Z",
      number: 7,
      label: "ready-for-agent",
    },
  ],
];

/** One open issue labelled ready-for-agent, as the readiness search answers it. */
export const readyIssue = (number: number, openBlockers = 0) => ({
  number,
  createdAt: "2026-01-05T00:00:00Z",
  issueDependenciesSummary: { blockedBy: openBlockers },
});

/** The readiness search's answer for the given issues, on one page. */
export const readySearch = (...nodes: unknown[]) => ({
  data: {
    search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes },
  },
});

/** A timeline event that sets or removes a label. */
export const labelled = (id: number, name: string, created: string) => ({
  id,
  event: "labeled",
  created_at: created,
  label: { name },
});

/** A timeline event that links an open blocker to the issue. */
export const blockedBy = (id: number, created: string) => ({
  id,
  event: "blocked_by_added",
  created_at: created,
});

/** A closed native blocker, as the blocked_by dependencies API lists it. */
export const closedBlocker = (number: number, closed: string) => ({
  number,
  state: "closed",
  closed_at: closed,
});

/** The `gh issue list` arguments a poll asks for when the latest signal is on 2026-01-12. */
export const ISSUE_LIST_ARGS = [
  "issue",
  "list",
  "--repo",
  "corekraft/kore",
  "--state",
  "all",
  "--limit",
  "1000",
  "--search",
  "updated:>=2026-01-12",
  "--json",
  "number,createdAt,closedAt",
];
