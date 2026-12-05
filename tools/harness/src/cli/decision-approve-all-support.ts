import { vi } from "vitest";
import {
  applyAnswer,
  approvedInputOf,
  approveAllsOf,
  bodyAt,
  decideAnswer,
  listedDecisionsOf,
  parseBrief,
  repliedSince,
  targetsOf,
  type AnswerAction,
  type BodyEdit,
  type DecisionBrief,
} from "../decision/index.js";
import type { IssueInput } from "../plan/index.js";
import { lineOf } from "./decision-answer-lines.js";
import { decisionApproveAllCommands } from "./decision-approve-all-commands.js";
import {
  readComments,
  readEdits,
  readOpenGraph,
  readOwnerItems,
  readRepo,
} from "./decision-approve-all-reads.js";
import { contextWith } from "./command-support.js";
import { ownerLogin } from "./poll-helpers.js";

export const REPO = "corekraft/kore";
export const OWNER = "corekraft-owner";
export const ROOT = "/repo";
export const URL =
  "https://github.com/corekraft/kore/issues/2254#issuecomment-1";
export const AT = "2026-11-29T04:00:00Z";
export const OWNER_BODY = "the owner-items body now";
export const BODY_AT = "the owner-items body at the approve all";
export const LINE = "the line lineOf prints for the report";
export const EDITS: BodyEdit[] = [
  { editedAt: "2026-11-29T05:00:00Z", diff: "a later body" },
];
const ENV = { KORE_ROLE: "lead" };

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
  unblocks: [2260],
  default: { kind: "none" },
};

export function decision(number: number): IssueInput {
  return {
    number,
    state: "open",
    labels: ["shape:decision"],
    body: "a brief",
    blockedBy: [],
  };
}

export const CLOSE: AnswerAction = {
  outcome: "close",
  issue: 2254,
  comment:
    "sender: the main session (decision answer)\nAnswered: approve, so the decision closes on its recommendation, A: Postgres.",
  dependents: [2260],
  ready: [2261],
};

export function harness(
  options: Record<string, string | boolean> = {},
  json = false,
) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const ctx = contextWith(
    {
      runner,
      root: () => Promise.resolve(ROOT),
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
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

export const run = () => decisionApproveAllCommands["approve-all"];

export function setUpApproveAll(): void {
  vi.resetAllMocks();
  vi.mocked(readRepo).mockResolvedValue({ value: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(readOwnerItems).mockResolvedValue({
    value: {
      body: OWNER_BODY,
      comments: [{ body: "approve all", at: AT, login: OWNER }],
    },
  });
  vi.mocked(readEdits).mockResolvedValue({ value: EDITS });
  vi.mocked(readOpenGraph).mockResolvedValue({
    value: [decision(2254), decision(2300)],
  });
  vi.mocked(readComments).mockResolvedValue({ value: [] });
  vi.mocked(approveAllsOf).mockReturnValue([{ at: AT }]);
  vi.mocked(bodyAt).mockReturnValue(BODY_AT);
  vi.mocked(listedDecisionsOf).mockReturnValue([2254]);
  vi.mocked(targetsOf).mockReturnValue({ targets: [2254], skipped: [] });
  vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
  vi.mocked(repliedSince).mockReturnValue(false);
  vi.mocked(approvedInputOf).mockImplementation((input) => input);
  vi.mocked(decideAnswer).mockReturnValue(CLOSE);
  vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
  vi.mocked(lineOf).mockReturnValue(LINE);
}
