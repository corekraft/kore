// The flow constraint's help record: beside the command in flow-constraint-command.ts, kept here so that file stays
// within the line budget. It is a record, not logic.
import type { CommandHelp } from "../runtime/index.js";

export const constraintHelp: CommandHelp = {
  purpose:
    "Reads the ledger and the idea records and prints the three flow waits of plan 18's baseline, each with its resolved spans and its still-open spans: the owner decision wait (an issue carries the needs-info label, from the label being added until it is removed or the issue closes); the slot wait (an issue is ready for an agent, from its readiness until the first session is launched for it); and the proof-to-activation wait (a confirmed live outcome or clearance for a flag in an environment, from the day it was recorded until the flag is activated there, reported for each environment apart). A span still open runs to --until or as-of. It names the largest wait, the row with the most waited seconds, resolved and open together. It writes nothing.",
  when: "When you want to know which wait the flow spends the most time in, before choosing what to speed up.",
  whenNot:
    "For stage time, lead time and the bottleneck across the delivery stages: use flow report.",
  flags: {
    "as-of":
      "The instant the constraint is read as of, an ISO 8601 UTC time such as 2026-01-02T03:04:05Z. Default now; a span still open runs to it.",
    since:
      "The start of the window, as an ISO 8601 UTC time. Default: the earliest time recorded in the ledger or the idea records.",
    until:
      "The end of the window, as an ISO 8601 UTC time; it must not be before --since. Default as-of; a later time is read as as-of.",
    ledger:
      "A ledger file to read, relative to the working directory; by default the shared ledger in the main checkout.",
  },
  examples: [
    {
      command: "harness flow constraint --since 2026-11-01T00:00:00Z",
      shows:
        "the three waits from 1 November 2026 to now, each resolved and open, and the largest named",
    },
    {
      command: "harness flow constraint --json --since 2026-11-01T00:00:00Z",
      shows:
        "the same figures as one object on stdout, with each span's start, end and seconds",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the constraint is printed",
    },
    {
      code: 1,
      meaning: "the ledger cannot be opened; the message names the fix",
    },
    {
      code: 2,
      meaning:
        "a flag value is not valid, such as a time that is not ISO 8601 UTC or --since after --until",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the ledger and the idea records; writes nothing. Malformed ledger lines are left out and counted as skippedLines",
  },
  seeAlso: ["flow report"],
};
