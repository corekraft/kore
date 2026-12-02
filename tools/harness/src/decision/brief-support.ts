import type { DecisionBrief } from "./brief.js";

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
