import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  runDecisionInbox,
  type DecisionInboxInput,
} from "../src/decision/index.js";
import type { Runner, RunResult } from "../src/runtime/index.js";

interface Decision {
  readonly issue: number;
  readonly title: string;
  readonly opened: string;
  readonly unblocks: number;
}

const reads = vi.hoisted(() => ({ open: [] as Decision[] }));

vi.mock("../src/plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/plan/index.js")>()),
  readGraphIssues: async () => [],
}));

vi.mock("../src/decision/inbox-open.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/decision/inbox-open.js")>()),
  openDecisions: async () => ({ open: reads.open, held: [] }),
  readIssue: async () => ({ title: "Owner items", comments: [] }),
}));
vi.mock("../src/decision/inbox-route.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/decision/inbox-route.js")>()),
  inboxItemOf: (decision: Decision) => ({
    route: "one-way",
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
    unblocks: decision.unblocks,
    counter: { kind: "none" },
  }),
}));
vi.mock("../src/decision/inbox-digest.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/decision/inbox-digest.js")>()),
  digestWindowStart: () => "2026-11-10",
  windowDigest: async () => ({
    text: "",
    folded: "<details></details>",
    shorter: [],
    model: {},
  }),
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

function decisionsOf(count: number, title: string): Decision[] {
  return Array.from({ length: count }, (_, index) => ({
    issue: 2300 + index,
    title,
    opened: "2026-11-20",
    unblocks: 1,
  }));
}

function numbersIn(body: string): Set<number> {
  return new Set(
    [...body.matchAll(/#(\d+)/g)].map((match) => Number(match[1])),
  );
}

function arrange(decisions: readonly Decision[], owner: string): void {
  stored = blockedBody(owner);
  edits = 0;
  run.mockClear();
  reads.open = [...decisions];
}

function inputOf(): DecisionInboxInput {
  return {
    repo: "corekraft/kore",
    cwd: "/repo",
    owner: "corekraft-owner",
    now: "2026-11-30T12:00:00.000Z",
    twoWayOn: false,
    recheckOn: false,
    counterOn: false,
    dryRun: false,
    readDigest: async () => ({
      defaults: [],
      pulls: [],
      reverted: new Set<number>(),
      falls: [],
    }),
  };
}

beforeEach(() => {
  reads.open = [];
});

describe("runDecisionInbox writes every open decision when the unowned text leaves too little room for the rows", () => {
  it("writes the inbox as numbers, so each open decision stays reachable from #1923, and leaves the owner's text exactly as it was", async () => {
    const decisions = decisionsOf(DECISION_COUNT, WORDY);
    arrange(decisions, LONG_OWNER_TEXT);

    const outcome = await runDecisionInbox(runner, inputOf());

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
    arrange(decisionsOf(2, WORDY), OWNER_TEXT);

    const outcome = await runDecisionInbox(runner, inputOf());

    expect(outcome).toMatchObject({ ok: true, run: { written: true } });
    expect(stored).toContain(
      `- #2300 ${WORDY}; unblocks 1; opened 2026-11-20; age 10 days`,
    );
    expect(stored.startsWith(OWNER_TEXT)).toBe(true);
  });

  it("refuses with nothing written when even the numbers leave the body over the limit", async () => {
    arrange(decisionsOf(DECISION_COUNT, WORDY), "o".repeat(65_500));

    const outcome = await runDecisionInbox(runner, inputOf());

    expect(outcome.ok).toBe(false);
    expect(edits).toBe(0);
  });
});
