import type { CommandHelp } from "../runtime/index.js";

export const twoWayDigestHelp: CommandHelp = {
  purpose:
    "Lists, from one day on, every two-way decision that defaulted and every pull request merged without the owner's approval: each with its date, its pattern (a pull request's declared safety pattern, or two-way for a default), its product, its evidence (the link to the pull request's Evidence section when its body has an Evidence section and its kore/evidence status on the merged head succeeded, else none recorded), and a later overturn or revert marked on its line. Each merge the owner did not approve has its kore/evidence status read on its merged head, whether or not it has a link, in batches of 50 merged heads through one read-only gh api graphql query per batch. A refused read stops the digest and names the first pull request of its batch. Counts come first, then the falls the capability ladder reports from the same day on (each rung a capability lost, with its date, capability, product and rung; a period with none says so in one line), then at most 50 lines in all, and a rest line names this command for what is not shown. Falls are listed beside the counts and never netted against them. Read-only: it writes no issue, comment, label, pull request or ledger event.",
  when: "When the owner wants to see what the factory settled without asking since a day: a window the decision inbox did not show, or a day's digest from the terminal.",
  whenNot:
    "When the owner has decisions to answer: the open decisions are the decision inbox, not this digest. This command defaults nothing, approves nothing and merges nothing.",
  flags: {
    since:
      "the first day of the window, YYYY-MM-DD; the window runs from 00:00 UTC of that day to now. Required, and a day that is not a real date is refused.",
  },
  examples: [
    {
      command: "harness decision two-way-digest --since 2026-11-22",
      shows:
        "the digest as text: a header with the totals, the counts by product and by pattern, then one line per item, defaults and reverts first",
    },
    {
      command: "harness decision two-way-digest --since 2026-11-22 --json",
      shows:
        "the digest as one object: since, total, defaulted, unaskedMerged, marked, byProduct, byPattern, falls (every fall of the window), items (every item, not only the ones the text shows; an unasked merge's evidence is its link, and when there is no link the evidence key is left out and evidenceReason says why), shown and command",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the digest is printed, as text or as the one JSON object under --json; a window with nothing in it prints its header and a line that says so",
    },
    {
      code: 1,
      meaning:
        "refused with nothing read past the failure: the ledger cannot be opened, a gh call fails, the capability ladder cannot be read (its message says what to fix), or one day alone holds what one listing reads (1000 merged pull requests), or the commits on main from the window on reach 1000, so some would be missing; pass a later --since",
    },
    {
      code: 2,
      meaning:
        "the --since flag is missing or is not a real YYYY-MM-DD day; nothing is read",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the decision.defaulted and decision.overturned events from the ledger, the merged pull requests and the commits on main from GitHub, the kore/evidence commit status of each merged head that the digest lists (in batches of 50 merged heads, through one read-only gh api graphql query per batch), the repository's name, and the capability ladder's reads that flow ladder makes (its documents, each listed item's GitHub facts, the proofs and activations); it writes nothing.",
  },
  seeAlso: ["decision post", "decision ask"],
};
