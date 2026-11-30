import type { CommandHelp } from "../runtime/index.js";

/** The help for `products check`, the product label audit of plan 18 Step 4 (ADR 0193, #2284). */
export const checkHelp: CommandHelp = {
  purpose:
    "Audits the open issues of one repository against the product table of docs/domains/context-map.md: each open issue must carry exactly one product-<slug> label the table lists, and product-none only where the table's none row gives its reason. Specs (the spec label), concept rollups (the concept label) and the issues the exempt list in the same file names are not reported. The exempt list sits between its exempt:begin and exempt:end markers.",
  when: "To see which open issues lack a product label, carry two, or name a product the table does not list, before a labelling pass (products apply) or after a label changes by hand.",
  whenNot:
    "Not to change a label; products apply does that, and a label written by hand is what this audit exists to catch. Not a gate yet: it reports and exits 0 (audit before enforce, AGENTS.md).",
  flags: {
    repo: "The repository to audit, as owner/name, such as corekraft/kore: the one whose open issues are read. Required; never defaulted.",
  },
  examples: [
    {
      command: "harness products check --repo corekraft/kore",
      shows:
        "each open issue with a finding, one line each, then a summary; the run exits 0 whatever it finds",
    },
    {
      command: "harness products check --repo corekraft/kore --json",
      shows:
        "one object with the repository, the mode audit, the counts and the findings",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the audit ran; findings, if any, are printed and do not fail the run",
    },
    {
      code: 1,
      meaning:
        "the table or the exempt list refused to read, or a gh read failed; the message names the fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "Reads the open issues of the repository through gh issue list, and the context map. It changes no label and no issue.",
  },
  seeAlso: ["products apply"],
};
