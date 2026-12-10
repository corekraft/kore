import type { CommandHelp } from "../runtime/index.js";

export const githubCallsHelp: CommandHelp = {
  purpose:
    "Prints the gh calls agents made in a window: how many there were, the ten largest callers by role and command, and the requests each merged pull request made. It reads the github.call events that a Bash tool records for each gh command an agent types. It does not count the harness runner's requests and does not sample the rate limit. A call is attributed to the pull request its agent linked most recently before the call; a call from an agent that linked no merged pull request in the window, or from a session with no agent, is unattributed and counted on its own line.",
  when: "To find which roles and commands make the most GitHub requests in a window, and which merged pull requests they serve.",
  whenNot:
    "To see the rate limit itself, or the harness runner's requests: neither is recorded in this report.",
  flags: {
    since:
      "The window's start, inclusive, as an ISO 8601 UTC time such as 2026-12-09T00:00:00Z. Default: 24 hours before --until.",
    until:
      "The window's end, exclusive, in the same form. Default: now. It must come after --since.",
    ledger:
      "A ledger file to read, relative to the working directory; by default the shared ledger in the main checkout.",
  },
  examples: [
    {
      command: "harness flow github-calls",
      shows:
        "the gh calls of the last 24 hours: the total, the ten largest callers, and each merged pull request's requests",
    },
    {
      command:
        "harness flow github-calls --since 2026-12-09T00:00:00Z --until 2026-12-10T00:00:00Z --json",
      shows:
        "the same figures for a bounded day as one JSON object, with the window and the malformed lines skipped",
    },
  ],
  exits: [
    { code: 0, meaning: "the figures are printed, even when no call was made" },
    {
      code: 1,
      meaning:
        "no ledger can be opened, so nothing is read; the message names the fix",
    },
    {
      code: 2,
      meaning:
        "a --since or --until that is not an ISO 8601 UTC time, or a window that does not end after it starts",
    },
  ],
  effects: {
    kind: "read-only",
    detail: "reads the stage ledger and prints; it writes nothing",
  },
  seeAlso: ["flow report", "flow hooks"],
};
