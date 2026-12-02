// Fixtures for the owner question's specs (ADR 0120, #2832): the spawn environment, the question input, the
// target issue and its brief, one counter-argument quote, the comment text the quote produces, and the ports
// each spec passes to askOwner, every collaborator a vi.fn. Test support only; each spec mocks the modules
// askOwner imports.
import { vi } from "vitest";
import type { IssueRead, Quote } from "./ask-outside.js";
import type { TriedQuote } from "./ask-research.js";
import type { AskPorts } from "./ask.js";
import type { DecisionTarget, IssueTarget } from "./decision.js";

export const ENV = { KORE_ROLE: "writer", KORE_AGENT: "writer-x" };
export const INPUT = {
  idea: "0008",
  category: "credentials",
  question: "Which token should the digest use?",
  action: "Store the new token in the local overlay.",
};
export const TARGET: DecisionTarget = {
  idea: "0008",
  number: "878",
  repo: "corekraft/kore",
};
/** A plain ticket's issue: no idea record, so the question names its issue number only. */
export const ISSUE_TARGET: IssueTarget = {
  number: "2054",
  repo: "corekraft/kore",
};
export const COMMENT = "https://github.com/corekraft/kore/issues/878#c2";
export const VERDICT_URL =
  "https://github.com/corekraft/kore/issues/878#issuecomment-2";
export const BRIEF: IssueRead = {
  body: "BRIEF BODY",
  comments: [{ body: "VERDICT", url: VERDICT_URL }],
};
export const OUTSIDE_QUOTE: Quote = {
  perspective: "outside-product",
  session: "challenger-outside",
  url: VERDICT_URL,
  counterArgument: "The token is shared with the release bot.",
};
export const QUESTION_TEXT =
  "Question for the owner (credentials): Which token should the digest use?\n\nProposed action: Store the new token in the local overlay.\n\nAnswer with a plain comment on this issue.";
export const REFUSAL = "Brief #878 has no counted outside-product verdict.";
export const RESEARCH_REFUSAL =
  "Brief #878 is not asked about, so nothing is labelled or posted: send it back to the researcher: the brief is incomplete. Then rerun this ask.";
export const TRIED_QUOTE: TriedQuote = {
  session: "research-1",
  tried: {
    flag: "a flag behind the local overlay, off by default",
    split: "splitting the store into two halves",
    staged: "a staged rollout to one pane first",
    alternative: "keeping the old store beside the new one",
    firstStep: "write the migration behind the flag",
  },
};
export const TRIED_BLOCK =
  "What was tried to make it reversible (researcher session research-1):\n> flag: a flag behind the local overlay, off by default\n> split: splitting the store into two halves\n> staged: a staged rollout to one pane first\n> alternative: keeping the old store beside the new one\n> first step: write the migration behind the flag";

/** Every collaborator of askOwner as a vi.fn that answers the happy path; a spec overrides only what it varies. */
export function ports(overrides: Partial<AskPorts> = {}): AskPorts {
  return {
    env: ENV,
    flagOn: vi.fn(() => Promise.resolve(true)),
    target: vi.fn(() => Promise.resolve(TARGET)),
    issue: vi.fn(() => Promise.resolve(ISSUE_TARGET)),
    researchFirstOn: vi.fn(() => Promise.resolve(false)),
    outsideProductOn: vi.fn(() => Promise.resolve(false)),
    read: vi.fn(() => Promise.resolve(BRIEF)),
    label: vi.fn(() => Promise.resolve()),
    post: vi.fn(() => Promise.resolve(COMMENT)),
    record: vi.fn(() => Promise.resolve({ ok: true as const })),
    ...overrides,
  };
}
