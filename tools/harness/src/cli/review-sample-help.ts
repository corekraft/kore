import type { CommandHelp } from "../runtime/index.js";

export const sampleHelp: CommandHelp = {
  purpose: `Samples the light merges of the last 7 days. A merge is picked when its number hashes to one in five. Each picked merge gets a Sonnet principles review, recorded in the ledger; the verdict blocks nothing. When at least 60 picked merges are sampled and more than 3 percent of them break a rule, the limit passes. With the light-path flag on, the command then reuses an open break issue and an open flag-off pull request if there are any. Filing the issue and opening the pull request are not built yet, so until they are, a passed limit with either one missing exits 1 and names the manual steps. With the flag off, it exits 0.`,
  when: "After light merges land, to check their rules on a sample of them and to stop the light path when the sample breaks the limit.",
  whenNot:
    "To review a pull request before it merges; use review run for that. It never blocks a merge.",
  flags: {
    "dry-run":
      "Print the merges a live run would review and the measure so far, and write nothing: no review, ledger event, issue or pull request.",
  },
  examples: [
    {
      command: "harness review sample --dry-run",
      shows: "the pending merges and the measure, with nothing written",
    },
    {
      command: "harness review sample",
      shows:
        "reviews each pending picked merge; when the limit passes, reuses an open break issue and flag-off pull request, or exits 1 and names the manual steps",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the sample ran, or the dry run printed its plan",
    },
    {
      code: 1,
      meaning:
        "a step failed, such as a review, the ledger or GitHub, or the limit passed with the light-path flag on and either no open break issue or no open flag-off pull request, which the command cannot file or open yet; the error names the fix",
    },
    {
      code: 2,
      meaning: "a usage error, such as an unknown flag",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "starts one principles-review session per pending picked merge and appends a review.run event per review; when the limit passes with the light-path flag on, it reuses an open break issue and flag-off pull request, and otherwise writes neither and exits 1; a dry run writes nothing",
  },
  seeAlso: ["review run", "flag activate"],
};
