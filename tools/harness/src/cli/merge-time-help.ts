import type { CommandHelp } from "../runtime/index.js";

export const mergeTimeHelp: CommandHelp = {
  purpose:
    "Prints the time from push to merge of the most recently updated merged pull requests: the middle value, and the slowest of 9 in 10. The push is read as the earliest start of a check run on the last commit of the pull request, and the merge is GitHub's merge time. A pull request whose last commit has more than 100 checks is not counted. It reads GitHub through gh and changes nothing.",
  when: "When you need to know how long a change takes from its push to its merge.",
  whenNot:
    "When you need the time of one pull request: run merge-time report --json, which gives the minutes of each merge it reads.",
  flags: {
    limit:
      "How many of the most recently updated merged pull requests to read, from 1 to 100; the default is 50.",
    repo: "The repository whose merges are read, as owner/name; the default is the origin repository.",
  },
  examples: [
    {
      command: "harness merge-time report",
      shows:
        "the count of merged pull requests with a push time, the middle value and the slowest of 9 in 10, such as 4.0 minutes and 10.0 minutes",
    },
    {
      command: "harness merge-time report --limit 20 --json",
      shows:
        "one JSON object with the two values in minutes and the minutes of each merge",
    },
  ],
  exits: [
    { code: 0, meaning: "the report is printed" },
    {
      code: 1,
      meaning:
        "GitHub cannot be read, or no merged pull request has a push time",
    },
    {
      code: 2,
      meaning:
        "a usage error: a --limit that is not a whole number from 1 to 100",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the merged pull requests and their check runs through gh and prints the report; it changes nothing",
  },
  seeAlso: ["pr checks", "main-red status"],
};

export const mergeTimeRequestsHelp: CommandHelp = {
  purpose:
    "Prints the GitHub requests of each merge: the calls that the gh wrapper logged after a merge's push and up to its merge. A call counts for a merge when its time is after the push and at or before the merge. A merge with no logged call in its window is printed as not known, never as zero. A refused call is not counted, because it never reached GitHub. It reads the merged pull requests through gh and the call log, and changes nothing.",
  when: "When you need to know how many GitHub requests a merge costs, to compare it with the budget of GitHub calls that all agents share.",
  whenNot:
    "When you need the time from push to merge: run merge-time report, which prints that time.",
  flags: {
    limit:
      "How many of the most recently updated merged pull requests to read, from 1 to 100; the default is 50.",
    repo: "The repository whose merges are read, as owner/name; the default is the origin repository.",
    log: "The directory of the gh call log, with one file per UTC day; the default is the KORE_GH_CALL_LOG setting.",
  },
  examples: [
    {
      command: "harness merge-time requests --log ~/.local/state/kore/gh-calls",
      shows:
        "each merge's requests, such as #12: 18 requests from push to merge, a merge that is not known, and the sum, such as Sum: 36 requests for 2 known merges.",
    },
    {
      command:
        "harness merge-time requests --limit 20 --log ~/.local/state/kore/gh-calls --json",
      shows:
        "one JSON object with the sum, the counts of not known and skipped merges, and each merge with its requests, null when not known",
    },
  ],
  exits: [
    { code: 0, meaning: "the requests are printed" },
    {
      code: 1,
      meaning:
        "GitHub or the call log cannot be read, no log directory is set, or no merged pull request has a push time",
    },
    {
      code: 2,
      meaning:
        "a usage error: a --limit that is not a whole number from 1 to 100",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the merged pull requests through gh and the day files of the call log, and prints the requests; it changes nothing",
  },
  seeAlso: ["merge-time report"],
};
