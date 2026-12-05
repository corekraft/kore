import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { digestOf, graph, input, SINCE } from "./inbox-support.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { inboxItemOf } from "./inbox-route.js";
import type { OpenDecision } from "./inbox-route.js";
import { runDecisionInbox } from "./inbox.js";
import type { InboxOutcome } from "./inbox.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./inbox-open.js", () => ({
  openDecisions: vi.fn(),
  readIssue: vi.fn(),
}));
vi.mock("./inbox-recheck.js", () => ({
  mainHeadOf: vi.fn(),
}));
vi.mock("./inbox-digest.js", () => ({
  OWNER_ISSUE: 1923,
  digestWindowStart: vi.fn(),
  windowDigest: vi.fn(),
}));
vi.mock("./inbox-route.js", () => ({
  inboxItemOf: vi.fn(),
}));

const WORDY = `Which store holds the backups, and who restores them when it is down? ${"x".repeat(950)}`;
const OWNER_TEXT = "Owner-written section, kept exactly as the owner wrote it.";
const LONG_OWNER_TEXT = "o".repeat(64_000);
const OK: RunResult = { stdout: "", stderr: "", code: 0 };
const DECISION_COUNT = 50;

let stored = "";
let edits = 0;

const run = vi.fn<Runner["run"]>(async (_command, args, options) => {
  if (args[1] === "view") {
    return { stdout: JSON.stringify({ body: stored }), stderr: "", code: 0 };
  }
  if (args[1] === "edit") {
    edits += 1;
    stored = options?.input ?? "";
    return OK;
  }
  throw new Error(`unexpected gh call: ${args.join(" ")}`);
});
const runner: Runner = { run };

function blockedBody(owner: string): string {
  return `${owner}\n<!-- two-way-digest:start -->\n<!-- two-way-digest:end -->\n<!-- decision-inbox:start -->\n<!-- decision-inbox:end -->\n`;
}

function decisionsOf(count: number, title: string): OpenDecision[] {
  return Array.from({ length: count }, (_, index) => ({
    issue: 2300 + index,
    title,
    opened: "2026-11-20",
    labels: ["shape:decision"],
    body: "BRIEF",
    comments: [],
    unblocks: 1,
  }));
}

function numbersIn(body: string): Set<number> {
  return new Set(
    [...body.matchAll(/#(\d+)/g)].map((match) => Number(match[1])),
  );
}

function arrange(decisions: readonly OpenDecision[], owner: string): void {
  stored = blockedBody(owner);
  edits = 0;
  run.mockClear();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(openDecisions).mockResolvedValue({
    open: [...decisions],
    held: [],
  });
  vi.mocked(readIssue).mockResolvedValue({
    title: "Owner items",
    comments: [],
  });
  vi.mocked(inboxItemOf).mockImplementation((decision) => ({
    route: "one-way",
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
    unblocks: decision.unblocks,
    counter: { kind: "none" },
  }));
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockResolvedValue(digestOf(""));
}

async function runInbox(): Promise<InboxOutcome> {
  return runDecisionInbox(runner, input());
}

beforeEach(() => {
  vi.mocked(readGraphIssues).mockReset();
  vi.mocked(openDecisions).mockReset();
  vi.mocked(readIssue).mockReset();
  vi.mocked(inboxItemOf).mockReset();
  vi.mocked(digestWindowStart).mockReset();
  vi.mocked(windowDigest).mockReset();
});

describe("runDecisionInbox writes every open decision when the unowned text leaves too little room for the rows", () => {
  it("writes the inbox as numbers, so each open decision stays reachable from #1923, and leaves the owner's text exactly as it was", async () => {
    const decisions = decisionsOf(DECISION_COUNT, WORDY);
    arrange(decisions, LONG_OWNER_TEXT);

    const outcome = await runInbox();

    expect(outcome).toMatchObject({ ok: true, run: { written: true } });
    expect(edits).toBe(1);
    expect(stored.startsWith(LONG_OWNER_TEXT)).toBe(true);
    const listed = numbersIn(stored);
    for (const decision of decisions) {
      expect(listed.has(decision.issue)).toBe(true);
    }
    expect(stored).not.toContain("restores them");
  });

  it("keeps the full rows, with their titles, counts and ages, when the body has room to spare", async () => {
    const decisions = decisionsOf(2, WORDY);
    arrange(decisions, OWNER_TEXT);

    const outcome = await runInbox();

    expect(outcome).toMatchObject({ ok: true, run: { written: true } });
    expect(stored).toContain(
      `- #2300 ${WORDY}; unblocks 1; opened 2026-11-20; age 10 days`,
    );
    expect(stored.startsWith(OWNER_TEXT)).toBe(true);
  });

  it("refuses with nothing written when even the numbers leave the body over the limit", async () => {
    arrange(decisionsOf(DECISION_COUNT, WORDY), "o".repeat(65_500));

    const outcome = await runInbox();

    expect(outcome.ok).toBe(false);
    expect(edits).toBe(0);
  });
});
