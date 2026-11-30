// Fixtures shared by the two specs of `decision approve-all` (plan 18, #2260). Test support only: no command reads
// it. Each spec mocks its own modules, since vi.mock applies to the file that calls it, and calls setUpApproveAll
// after its mocks are in place.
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

export const REPO = "corekraft/kore";
export const ROOT = "/repo";
export const URL =
  "https://github.com/corekraft/kore/issues/2254#issuecomment-1";
export const AT = "2026-11-29T04:00:00Z";
export const OWNER_BODY = "the owner-items body now";
export const BODY_AT = "the owner-items body at the approve all";
export const LINE = "the line lineOf prints for the report";
export const EDITS: BodyEdit[] = [
  { createdAt: "2026-11-29T05:00:00Z", diff: "a later body" },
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

/** One open decision as the graph reader returns it, carrying a brief. */
export function decision(number: number): IssueInput {
  return {
    number,
    state: "open",
    labels: ["shape:decision"],
    body: "a brief",
    blockedBy: [],
  };
}

/** The close an approve decides: completed on its recommendation, unblocking one issue and readying another. */
export const CLOSE: AnswerAction = {
  outcome: "close",
  issue: 2254,
  comment:
    "sender: the main session (decision answer)\nAnswered: approve, so the decision closes on its recommendation, A: Postgres.",
  dependents: [2260],
  ready: [2261],
};

/** A command context over fakes, its output captured, and the runner it was given. */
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

/** The `decision approve-all` command, read from the table it is registered in. */
export const run = () => decisionApproveAllCommands["approve-all"];

/** The defaults every spec starts from: one approve all at AT that lists #2254, an open #2254 and #2300, and a close that succeeds. */
export function setUpApproveAll(): void {
  vi.resetAllMocks();
  vi.mocked(readRepo).mockResolvedValue({ value: REPO });
  vi.mocked(readOwnerItems).mockResolvedValue({
    value: { body: OWNER_BODY, comments: [{ body: "approve all", at: AT }] },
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
