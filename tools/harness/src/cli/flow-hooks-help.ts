// The help record for `flow hooks`: the calls and CPU the hooks cost the host per minute (#2354).
import type { CommandHelp } from "../runtime/index.js";

export const hooksHelp: CommandHelp = {
  purpose:
    "Prints what the hooks cost the host in a window: how many hook runs happened, how many CPU seconds they used, and the same per minute, with the share of one CPU and each hook's part. The figures come from the hook.time events every hook run appends to the ledger, so a window before those events existed reads as no hook runs.",
  when: "To judge whether the hooks are worth a resident process: read the CPU per minute over an hour at the current agent count, or compare two windows, before and after a change to how the hooks run.",
  whenNot:
    "To see the host's load and memory rather than the hooks: use flow report, which reads host-sample events. To add an event, use ledger record.",
  flags: {
    since:
      "The window's start, inclusive, as an ISO 8601 UTC time such as 2026-11-29T10:00:00Z. Default: an hour before now.",
    until:
      "The window's end, exclusive, in the same form. Default: now. It must come after --since.",
    ledger:
      "The ledger file to read, relative to the working directory. Default: the shared ledger under the main checkout root.",
  },
  examples: [
    {
      command: "harness flow hooks",
      shows:
        "the hook runs of the last hour: their count, CPU seconds and CPU per minute, the share of one CPU, and each hook's part",
    },
    {
      command:
        "harness flow hooks --since 2026-11-29T10:00:00Z --until 2026-11-29T10:30:00Z --json",
      shows:
        "the same figures for a half hour as one JSON object, with the window and the malformed lines skipped",
    },
  ],
  exits: [
    { code: 0, meaning: "the figures are printed, even when no hook ran" },
    {
      code: 1,
      meaning:
        "no shared ledger root can be found, so nothing is read; the message names the fix",
    },
    {
      code: 2,
      meaning:
        "a --since or --until that is not an ISO 8601 UTC time, or a window that does not end after it starts",
    },
  ],
  effects: {
    kind: "read-only",
    detail: "reads the ledger's hook.time events and prints; it writes nothing",
  },
  seeAlso: ["flow report", "ledger list"],
};
