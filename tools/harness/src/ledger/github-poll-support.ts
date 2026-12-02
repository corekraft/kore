import { vi } from "vitest";
import { failed, ok, type FakeRunner } from "./ledger-support.js";
import type { LedgerEvent } from "./schema.js";

export interface Gh {
  issues?: unknown;
  prs?: unknown;
  events?: unknown[][];
  failure?: { code: number; stderr: string };
  rateLimit?: string;
}

const printed = (value: unknown, fallback: string): string => {
  if (typeof value === "string") {
    return value;
  }
  return value === undefined || value === null
    ? fallback
    : JSON.stringify(value);
};

function answer(gh: Gh, args: readonly string[]): string {
  const text = args.join(" ");
  const page = Number(/&page=(\d+)/.exec(text)?.[1] ?? "1");
  if (text.includes("rate_limit")) {
    return gh.rateLimit ?? "{}";
  }
  if (args[0] === "issue" || args[0] === "pr") {
    return printed(args[0] === "issue" ? gh.issues : gh.prs, "[]");
  }
  return JSON.stringify(gh.events?.[page - 1] ?? []);
}

export function answerGh(runner: FakeRunner, gh: Gh) {
  runner.run.mockImplementation((_command, args) => {
    const isRateLimit = args.join(" ").includes("rate_limit");
    if (gh.failure !== undefined && !isRateLimit) {
      return Promise.resolve(failed(gh.failure.code, gh.failure.stderr));
    }
    return Promise.resolve(ok(answer(gh, args)));
  });
}

export function heldLock() {
  return {
    ok: true as const,
    refresh: vi.fn(() => Promise.resolve()),
    release: vi.fn(() => Promise.resolve()),
  };
}

export const known = (id: string, occurredAt: string) =>
  ({
    id,
    source: "github",
    kind: "issue.opened",
    occurredAt,
    schema: 1,
    recordedAt: occurredAt,
  }) as LedgerEvent;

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

export const READY = {
  id: "github:issue.ready:7:11",
  source: "github" as const,
  kind: "issue.ready" as const,
  occurredAt: "2026-01-07T00:00:00Z",
  number: 7,
};

export const REOPEN_EVENT = [
  [
    {
      id: 9,
      event: "reopened",
      created_at: "2026-01-09T00:00:00Z",
      issue: { number: 7 },
    },
  ],
];

export const REOPEN_CALLS = [
  [
    {
      id: "github:issue.reopened:9",
      source: "github",
      kind: "issue.reopened",
      occurredAt: "2026-01-09T00:00:00Z",
      number: 7,
    },
  ],
];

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
