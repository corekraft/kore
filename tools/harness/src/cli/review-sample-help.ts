import type { CommandHelp } from "../runtime/index.js";

export const sampleHelp: CommandHelp = {
  purpose: `Samples the light merges of the last 7 days. A merge is picked when its number hashes to one in five. Each picked merge gets a Sonnet principles review, recorded in the ledger; the verdict blocks nothing. When at least 60 picked merges are sampled and more than 3 percent of them break a rule, the limit passes. With the light-path flag on, the command then files the break issue, or reuses an open one, and opens the flag-off pull request, or reuses an open one. That pull request sets light-path to false in the local overlay and declares feature-flagged; the judge merges it like any change, and the command never merges it. With the flag off, it exits 0.`,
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
        "reviews each pending picked merge; when the limit passes, files or reuses the break issue, then opens or reuses the flag-off pull request",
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
        "a step failed, such as a review, the ledger or GitHub, or the limit passed with the light-path flag on and origin/main's local overlay does not set light-path to true, so there is no flag to turn off; the error names the fix",
    },
    {
      code: 2,
      meaning: "a usage error, such as an unknown flag",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "starts one principles-review session per pending picked merge and appends a review.run event per review; when the limit passes with the light-path flag on, it files or reuses the break issue, pushes a flag-off branch and opens or reuses its pull request; a dry run writes nothing",
  },
  seeAlso: ["review run", "flag activate"],
};
