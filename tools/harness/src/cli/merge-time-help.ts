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
