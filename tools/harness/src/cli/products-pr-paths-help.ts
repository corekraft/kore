import type { CommandHelp } from "../runtime/index.js";

/** The help for `products pr-paths`, the audit of plan 18 Step 4 that a pull request touches only its product's paths (ADR 0193, #2286). */
export const prPathsHelp: CommandHelp = {
  purpose:
    "Audits one pull request: reads the issue its body links with a Refs, Closes or Fixes line at the start of a line, takes that issue's product-<slug> label, and reports each changed path outside the product's owns, with the domains that own it. A domain product's owns come from its charter; a cross-domain product's come from the cross-domain table of docs/domains/context-map.md. A pull request is reported as not audited, with the fix, not as an error, when its body links no issue or several, its issue has no product label or several, the label is product-none, its product-<slug> label names no product in the products table, or its product has no owns to check against.",
  when: "Before the judge reads a pull request, to see whether its changes reach past the product its issue names, or after a label or an owns list changes.",
  whenNot:
    "Not to change a label or an owns list; products apply and the charters do that. Not a gate yet: it reports and exits 0 (audit before enforce, AGENTS.md).",
  flags: {
    repo: "The repository the pull request is in, as owner/name, such as corekraft/kore: the one whose pull request is read. Required; never defaulted.",
  },
  operand:
    "The pull request number, such as 2750: digits of 1 or more. Required; a number that is not digits, or is below 1, is refused.",
  examples: [
    {
      command: "harness products pr-paths 2750 --repo corekraft/kore",
      shows:
        "each changed path outside the product's owns with the domains that own it, then the summary; the run exits 0 whatever it finds",
    },
    {
      command: "harness products pr-paths 2750 --repo corekraft/kore --json",
      shows:
        "one object with the repository, the mode audit, the PR, its issue and product, the count checked and the paths outside",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the audit ran; paths outside the product, and a pull request not audited, are printed and do not fail the run",
    },
    {
      code: 1,
      meaning:
        "a missing --repo, a PR number that is not digits or is below 1, the tables, a charter, a gh read, or a pull request with 100 or more changed files (gh may cut that list short) refused the audit; the message names the fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "Reads the pull request and its linked issue through gh, and the context map and the charters from the checkout. It changes no label, no issue and no pull request.",
  },
  seeAlso: ["products check", "products apply"],
};
