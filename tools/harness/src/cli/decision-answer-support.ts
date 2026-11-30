// Fixtures shared by the three specs of `decision answer` (#2256). Test support only: no command reads
// it, and each spec mocks its own modules, since vi.mock applies to the file that calls it.
import { vi } from "vitest";
import {
  applyAnswer,
  decideAnswer,
  decisionFreeTextReadbackOn,
  decisionTwoWayCheckOn,
  parseBrief,
  twoWayOf,
  type AnswerClose,
  type AnswerReject,
  type DecisionBrief,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { readGraphIssues, type IssueInput } from "../plan/index.js";
import type { FileSystem } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { decisionAnswerCommands } from "./decision-answer-commands.js";

export const REPO = "corekraft/kore";
export const URL = "https://github.com/corekraft/kore/issues/12#issuecomment-1";
const ENV = { KORE_ROLE: "lead" };
const DECISION_LABEL = "shape:decision";

export const BRIEF: DecisionBrief = {
  question: "Which store does the ledger use?",
  category: "product-scope",
  options: ["A: Postgres", "B: SQLite"],
  evidence: ["the spike in #2200"],
  recommendation: "A: Postgres",
  tests: {
    flagOrNoChange: false,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  reversibility: "a migration can move back to SQLite",
  unblocks: [13],
  default: { kind: "none" },
};

/** One issue as graph's reader returns it: open and carrying the decision label unless a field says otherwise. */
export function issue(
  number: number,
  fields: Partial<IssueInput> = {},
): IssueInput {
  return {
    number,
    state: "open",
    labels: [DECISION_LABEL],
    body: "a brief",
    blockedBy: [],
    ...fields,
  };
}

/** A close the decision makes, with the comment it posts and the issues it unblocks. */
export function close(
  issueNumber: number,
  fields: Partial<AnswerClose> = {},
): AnswerClose {
  return {
    outcome: "close",
    issue: issueNumber,
    comment: `sender: the main session (decision answer)\nAnswered: approve.`,
    dependents: [13],
    ready: [14],
    ...fields,
  };
}

/** A reject the decision makes: closed as not planned, its transitive dependents affected, and its direct one sent to triage. */
export function reject(
  issueNumber: number,
  fields: Partial<AnswerReject> = {},
): AnswerReject {
  return {
    outcome: "reject",
    issue: issueNumber,
    comment:
      "sender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: 2 open issues transitively: #13, #14.\nSent to triage: #13.",
    dependents: [13, 14],
    direct: [13],
    notice:
      "sender: the main session (decision answer)\nRejected: #12 (Which store does the ledger use?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.",
    ...fields,
  };
}

/** The gh reads the command makes: the repository's name, and each issue's comments by number. */
export function stubReads(
  comments: Record<number, { body: string; createdAt: string }[]> = {},
): void {
  vi.mocked(ghJson).mockImplementation(async (_runner, label, args) => {
    if (label === "repo view") {
      return { nameWithOwner: REPO };
    }
    return { comments: comments[Number(args[2])] ?? [] };
  });
}

/** The defaults every spec starts from: one open decision with a brief, no owner reply, and a close that succeeds. */
export function setUpDecisions(): void {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(readGraphIssues).mockResolvedValue([issue(12)]);
  vi.mocked(decideAnswer).mockReturnValue({
    outcome: "none",
    reason: "no owner reply",
  });
  vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
  vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
  vi.mocked(decisionFreeTextReadbackOn).mockResolvedValue(false);
  vi.mocked(twoWayOf).mockReturnValue(false);
  stubReads();
}

/** A command context over fakes, its output captured, and the runner and file system it was given. */
export function harness(
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  // The cast stands in for the file system, which the flag reader is mocked over and never reaches.
  const fs = {} as unknown as FileSystem;
  const ctx = contextWith(
    {
      runner,
      fs,
      root: () => Promise.resolve("/repo"),
      env: ENV,
      stdout: (text: string) => out.push(text),
      stderr: (text: string) => err.push(text),
    },
    options,
    json,
  );
  return {
    ctx,
    runner,
    fs,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

/** The `decision answer` command, read from the table it is registered in. */
export const run = () => decisionAnswerCommands["answer"];
