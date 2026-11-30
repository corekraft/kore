// The flow constraint's help record: beside the command in flow-constraint-command.ts, kept here so that file stays
// within the line budget. It is a record, not logic.
import type { CommandHelp } from "../runtime/index.js";

export const constraintHelp: CommandHelp = {
  purpose:
    "Reads the ledger, the idea records and GitHub's pull requests, and prints the four flow waits of plan 18, each with its resolved spans and its still-open spans: the owner decision wait (an issue carries the needs-info label, from the label being added until it is removed or the issue closes); the slot wait (an issue is ready for an agent, from its readiness until the first session is launched for it); the PR wait (a pull request, from its opening until its merge, or to the window's end while it is open; its line also gives the p50, p75 and p90 of the hours from opening to merge over the merged pull requests in the window, split into two-way doors and the rest, where a two-way door is a body declaring no-behaviour-change, feature-flagged, dark-launched or expand-contract, and the open pull requests with the oldest named); and the proof-to-activation wait (a recorded proof that flag activate would count for a flag in an environment, from the day it was recorded until the flag is activated there, reported for each environment apart). Which outcome is a proof is the flag domain's rule, the one activation applies: a main-lock live run counts only against the release chart lock, and an owner waiver does not count in a production environment (ADR 0147). A span still open runs to --until or as-of. It names the largest wait, the row with the most waited seconds, resolved and open together. It then prints the send-back share and the host load: the send-backs per merged change over the window, with the trailing days before it, as flow report reads them (the minimum merged changes comes from the harness config's cost settings); and the load against live sessions from host-sample events, the median and peak 1-minute load per session count, flagged when above the trailing median by more than its spread, or a line that no host-sample is in the range. It then prints the work in progress against its flow limits (plan 18, Flow limits): the open pull requests per product, each with its limit and whether it binds, read from the product-* labels of the issues each one refs, against 2, and a pull request none of whose issues has a product label falls back to its plan18-* lane (printed as one with no product label); the open pull requests in each shape stage of ADR 0192 (decision, contract, implementation, live proof, activation), each counted once in each stage its issues carry, with those in no stage counted apart and no limit; approved but unlanded pull requests, open at as-of with a latest review of APPROVED, against 4; and dark unproven flags, off in every environment with no counted proof, against 1.5 times the weekly proof capacity (the counted proofs in the 14 days to as-of, divided by 2), or the provisional 6 while no counted proof falls in those days. It writes nothing.",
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
    "chart-lock":
      "The release's platform-charts.lock.json: a main-lock live run counts as a proof only when its charts equal this lock, as activation requires. Without it no main-lock live run counts. A relative path is read from the repository root.",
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
      meaning:
        "the ledger cannot be opened, the flag domain refuses to read the proofs (a chart lock it cannot read, or an overlay whose production mark is not true or false), the flag manifest cannot be read, the harness config's cost settings are not valid, or gh cannot list the pull requests (not installed or logged in, or a listing at its 1000 limit, the open ones or one week of merged ones); the message names the fix",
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
      "reads the ledger, the idea records, the environment overlays, the flag manifest, the harness config's cost settings, the chart lock named by --chart-lock, and the pull requests through gh pr list (the open ones once, the merged ones a week at a time over the window, each pull request's safety pattern from its body); writes nothing. Malformed ledger lines are left out and counted as skippedLines",
  },
  seeAlso: ["flow report"],
};
