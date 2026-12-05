import { beforeEach, describe, expect, it } from "vitest";
import {
  runDecisionInbox,
  type DecisionInboxInput,
} from "../src/decision/index.js";
import type { Runner, RunResult } from "../src/runtime/index.js";

const REPO = "corekraft/kore";
const OWNER_ISSUE = 1923;
const WORDY = `Which store holds the backups, and who restores them when it is down? ${"x".repeat(950)}`;
const OWNER_TEXT = "Owner-written section, kept exactly as the owner wrote it.";
const LONG_OWNER_TEXT = "o".repeat(64_000);
const DECISION_COUNT = 50;

interface Listed {
  readonly number: number;
  readonly state: "open";
  readonly labels: readonly { readonly name: string }[];
  readonly body: string;
  readonly created_at: string;
}

let stored = "";
let edits = 0;
let decisions: Listed[] = [];

function ok(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function openPageOf(listed: readonly Listed[]) {
  return {
    totalCount: listed.length,
    pageInfo: { hasNextPage: false, endCursor: null },
    nodes: listed.map((decision) => ({
      number: decision.number,
      state: "OPEN",
      body: decision.body,
      createdAt: decision.created_at,
      labels: { totalCount: decision.labels.length, nodes: decision.labels },
      assignees: { totalCount: 0, nodes: [] },
      blockedBy: { totalCount: 0, nodes: [] },
    })),
  };
}

function graphqlAnswer(args: readonly string[]): RunResult {
  const query = args.find((arg) => arg.startsWith("query=")) ?? "";
  if (query.includes("issues(states: OPEN")) {
    const data = { repository: { issues: openPageOf(decisions) } };
    return ok(JSON.stringify({ data }));
  }
  return {
    stdout: "",
    stderr: `unexpected graphql query: ${query.slice(0, 80)}`,
    code: 1,
  };
}

function answer(args: readonly string[], input?: string): RunResult {
  if (args[0] === "api" && args[1] === "graphql") {
    return graphqlAnswer(args);
  }
  if (args[1] === "view") {
    const number = Number(args[2]);
    const json = args[args.indexOf("--json") + 1];
    if (json === "body") {
      return ok(JSON.stringify({ body: stored }));
    }
    const title = number === OWNER_ISSUE ? "Owner items" : WORDY;
    return ok(JSON.stringify({ title, comments: [] }));
  }
  if (args[1] === "edit") {
    edits += 1;
    stored = input ?? "";
    return ok("");
  }
  return {
    stdout: "",
    stderr: `unexpected gh call: ${args.join(" ")}`,
    code: 1,
  };
}

const run = (
  _command: string,
  args: readonly string[],
  options?: { readonly input?: string },
): Promise<RunResult> => Promise.resolve(answer(args, options?.input));
const runner: Runner = { run };

function blockedBody(owner: string): string {
  return `${owner}\n<!-- two-way-digest:start -->\n<!-- two-way-digest:end -->\n<!-- decision-inbox:start -->\n<!-- decision-inbox:end -->\n`;
}

function openDecisions(count: number): Listed[] {
  return Array.from({ length: count }, (_, index) => ({
    number: 2300 + index,
    state: "open",
    labels: [{ name: "shape:decision" }],
    body: "BRIEF",
    created_at: "2026-11-20T08:00:00Z",
  }));
}

function numbersIn(body: string): Set<number> {
  return new Set(
    [...body.matchAll(/#(\d+)/g)].map((match) => Number(match[1])),
  );
}

function arrange(count: number, owner: string): void {
  stored = blockedBody(owner);
  edits = 0;
  decisions = openDecisions(count);
}

function inputOf(): DecisionInboxInput {
  return {
    repo: REPO,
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
  arrange(0, "");
});

describe("runDecisionInbox writes every open decision when the unowned text leaves too little room for the rows", () => {
  it("writes the inbox as numbers, so each open decision stays reachable from #1923, and leaves the owner's text exactly as it was", async () => {
    arrange(DECISION_COUNT, LONG_OWNER_TEXT);

    const outcome = await runDecisionInbox(runner, inputOf());

    expect(outcome).toMatchObject({ ok: true, run: { written: true } });
    expect(edits).toBe(1);
    expect(stored.startsWith(LONG_OWNER_TEXT)).toBe(true);
    const listed = numbersIn(stored);
    for (const decision of decisions) {
      expect(listed.has(decision.number)).toBe(true);
    }
    expect(stored).not.toContain("restores them");
  });

  it("keeps the full rows, with their titles and ages, when the body has room to spare", async () => {
    arrange(2, OWNER_TEXT);

    const outcome = await runDecisionInbox(runner, inputOf());

    expect(outcome).toMatchObject({ ok: true, run: { written: true } });
    expect(stored).toContain(
      `- #2300 ${WORDY}; opened 2026-11-20; age 10 days`,
    );
    expect(stored.startsWith(OWNER_TEXT)).toBe(true);
  });

  it("refuses with nothing written when even the numbers leave the body over the limit", async () => {
    arrange(DECISION_COUNT, "o".repeat(65_500));

    const outcome = await runDecisionInbox(runner, inputOf());

    expect(outcome.ok).toBe(false);
    expect(edits).toBe(0);
  });
});
