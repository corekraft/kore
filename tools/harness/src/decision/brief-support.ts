import type { DecisionBrief } from "./brief.js";

/**
 * A complete decision brief, as the brief parser returns one, for a spec that needs a brief to hand a
 * unit. The spec overrides the fields it tests; the rest are a complete, valid brief, so no cast is needed.
 */
export function briefFixture(
  overrides: Partial<DecisionBrief> = {},
): DecisionBrief {
  return {
    question: "Which store holds the backups?",
    category: "product-scope",
    options: ["A", "B"],
    evidence: [],
    recommendation: "A",
    tests: {
      flagOrNoChange: true,
      revertable: true,
      noExternalEffect: true,
      destroysNothing: true,
    },
    reversibility: "none tried: the decision is one-way",
    unblocks: [],
    default: { kind: "none" },
    ...overrides,
  };
}
