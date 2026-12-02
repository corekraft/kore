// Fixtures shared by the two specs of the decision inbox unit (plan 18, #2262). Test support only: no
// command or unit reads it, and each spec mocks its own modules, since vi.mock applies to the file that
// calls it.
import { vi } from "vitest";
import type { IssueInput } from "../plan/index.js";
import type { BriefResult, MissingField } from "./brief.js";
import type { DecisionInboxInput } from "./inbox.js";
import type { DigestSource } from "./inbox-digest.js";
import type { OpenDecision } from "./inbox-route.js";
import type { TwoWayDigest } from "./two-way-digest-render.js";

export const REPO = "corekraft/kore";
export const CWD = "/repo";
export const OWNER = "corekraft-owner";
export const NOW = "2026-11-30T12:00:00.000Z";
/** Seven days before NOW: the window's floor when the owner has no untagged comment. */
export const FLOOR = "2026-11-23";
/** The day of the owner's untagged comment in the window fixtures. */
export const SINCE = "2026-11-10";

export const BRIEF_2300 = "BRIEF-2300";
export const HOLD_2301 = "HOLD-2301";

export const MISSING: MissingField[] = [
  {
    field: "category",
    reason: "write one declared category, such as product-scope",
  },
];

export function issue(
  overrides: Partial<IssueInput> & { number: number },
): IssueInput {
  return {
    state: "open",
    labels: ["shape:decision"],
    body: BRIEF_2300,
    blockedBy: [],
    createdAt: "2026-11-20T08:00:00Z",
    ...overrides,
  };
}

/** The open issues the graph reader returns: two decisions and one ordinary ticket. */
export function graph(): IssueInput[] {
  return [
    issue({ number: 2300, labels: ["shape:decision"], body: BRIEF_2300 }),
    issue({
      number: 2301,
      labels: ["shape:decision", "decision:one-way-wait"],
      body: HOLD_2301,
      createdAt: "2026-11-21T08:00:00Z",
    }),
    issue({
      number: 2302,
      labels: ["ready-for-agent"],
      body: "not a decision",
    }),
  ];
}

/** A complete brief, dated by 2026-12-14, with two-way-door tests all ticked. */
export function briefFixture(): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: {
        flagOrNoChange: true,
        revertable: true,
        noExternalEffect: true,
        destroysNothing: true,
      },
      reversibility: "none tried, the store is one file",
      unblocks: [2301],
      default: { kind: "dated", option: "A", date: "2026-12-14" },
    },
  };
}

/** The open decision for #2300, as openDecisions returns it: two issues unblocked, no comments. */
export const DECISION_2300: OpenDecision = {
  issue: 2300,
  title: "Title of #2300",
  opened: "2026-11-20",
  labels: ["shape:decision"],
  body: BRIEF_2300,
  comments: [],
  unblocks: 3,
};

/** The open decision for #2301, as openDecisions returns it: one issue unblocked, no comments. */
export const DECISION_2301: OpenDecision = {
  issue: 2301,
  title: "Title of #2301",
  opened: "2026-11-21",
  labels: ["shape:decision", "decision:one-way-wait"],
  body: HOLD_2301,
  comments: [],
  unblocks: 1,
};

export function fakeDigest(
  overrides: Partial<DigestSource> = {},
): DigestSource {
  return {
    defaults: [],
    pulls: [],
    reverted: new Set<number>(),
    falls: [],
    ...overrides,
  };
}

export function digestOf(
  text: string,
  shorter: readonly string[] = [],
): TwoWayDigest {
  return {
    text,
    folded: `<details>${text}</details>`,
    shorter,
    model: {
      since: SINCE,
      total: 0,
      defaulted: 0,
      unaskedMerged: 0,
      marked: 0,
      byProduct: [],
      byPattern: [],
      falls: [],
      items: [],
      shown: 0,
      command:
        "node skills/bin/harness.mjs decision two-way-digest --since 2026-11-10",
    },
  };
}

export function input(
  overrides: Partial<DecisionInboxInput> = {},
): DecisionInboxInput {
  return {
    repo: REPO,
    cwd: CWD,
    owner: OWNER,
    now: NOW,
    twoWayOn: false,
    recheckOn: false,
    counterOn: false,
    dryRun: false,
    readDigest: vi.fn(async () => fakeDigest()),
    ...overrides,
  };
}
