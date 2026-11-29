// The help record for `flow hooks`: the calls and CPU the hooks cost the host per minute (#2354).
import type { CommandHelp } from "../runtime/index.js";

export const hooksHelp: CommandHelp = {
  purpose:
    "Prints what the hooks cost the host in a window: how many hook runs happened, how many CPU seconds they used, and the same per minute, with the share of one CPU and each hook's part. The figures come from the hook-times file beside the ledger (.kore/state/hook-times.jsonl under the main checkout), which a hook run appends to only while hook-server is on in the local overlay; with it off the file is not written, and a window with no runs reads as none.",
  when: "To compare the hooks' CPU before and after a change to how they run, such as a rehearsal of hook-server in a throwaway copy: read the CPU per minute over two windows at the same agent count.",
  whenNot:
    "To see the host's load and memory rather than the hooks: use flow report, which reads host-sample events.",
  flags: {
    since:
      "The window's start, inclusive, as an ISO 8601 UTC time such as 2026-11-29T10:00:00Z. Default: an hour before now.",
    until:
      "The window's end, exclusive, in the same form. Default: now. It must come after --since.",
    file: "The hook-times file to read, relative to the working directory. Default: .kore/state/hook-times.jsonl under the main checkout root.",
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
        "the same figures for a half hour as one JSON object, with the window, the file read and the malformed lines skipped",
    },
  ],
  exits: [
    { code: 0, meaning: "the figures are printed, even when no hook ran" },
    {
      code: 1,
      meaning:
        "no main checkout root can be found, so nothing is read; the message names the fix",
    },
    {
      code: 2,
      meaning:
        "a --since or --until that is not an ISO 8601 UTC time, or a window that does not end after it starts",
    },
  ],
  effects: {
    kind: "read-only",
    detail: "reads the hook-times file and prints; it writes nothing",
  },
  seeAlso: ["flow report"],
};
