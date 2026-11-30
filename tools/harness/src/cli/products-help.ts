import type { CommandHelp } from "../runtime/index.js";

/** The help for `products apply`, the labelling pass of plan 18 Step 4 (ADR 0193, #2283). */
export const applyHelp: CommandHelp = {
  purpose:
    "Gives each open issue named in the product table of docs/domains/context-map.md exactly one product-<slug> label, creating the labels the repository lacks. Specs are never labelled.",
  when: "After the product table changes, or after a domain researcher corrects an item: rerun it with --override <issue>=<slug> to re-apply the correction. A rerun over a labelled repository changes nothing.",
  whenNot:
    "Not to read the labels; use gh label list or gh issue list. Not for a single issue's label by hand; a product label written by hand is what the product label check (#2284) exists to catch.",
  flags: {
    repo: "The repository, as owner/name, such as corekraft/kore: the environment whose labels change. Required; never defaulted.",
    "dry-run":
      "Print each label it would create and each issue edit it would make, and write nothing.",
    override:
      "A correction, as <issue>=<slug> such as 1565=factory. It wins over the table's row for that issue. Repeatable.",
  },
  examples: [
    {
      command: "harness products apply --repo corekraft/kore --dry-run",
      shows:
        "each label it would create and each issue edit, with nothing written",
    },
    {
      command:
        "harness products apply --repo corekraft/kore --override 1565=factory",
      shows:
        "the labels created and the issues edited, one line each, for the table with the override applied",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every table item carries its product label, after any change made",
    },
    {
      code: 1,
      meaning:
        "the table, the override or a gh call refused the change; the message names the fix",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Creates the missing product-<slug> labels and adds or removes product labels on the open issues the table names. --dry-run only reads.",
  },
  seeAlso: ["lanes sync"],
};
