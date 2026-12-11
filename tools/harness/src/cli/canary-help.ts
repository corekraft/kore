import type { CommandHelp } from "../runtime/index.js";

export const reportHelp: CommandHelp = {
  purpose:
    "Counts each UTC day of a range of canary minutes, read from the log reader pod of a named kubectl context, as up, down or excluded minutes, and prints the counts as one JSON object. A minute is down when its record is missing, when a request in it failed, or when it has a gap. A minute inside an item of infra/catalog/canary-exclusions.json counts as excluded and not down, and the report lists each item it used. It only reads: it writes no file and changes no log.",
  when: "To see how many minutes the canary prober was up on each day of a range, from the logs it wrote to its log reader.",
  whenNot:
    "To change a log or an exclusion. The command reads the logs and counts them; it never changes them.",
  flags: {
    from: "The first UTC day of the range, in the form yyyy-mm-dd, such as 2026-12-06. Required.",
    to: "The last UTC day of the range, in the form yyyy-mm-dd, on or after --from. Left out, the range is the single day --from.",
    context:
      "The kubectl context of the environment whose log reader is read, such as kore-vps. Required; the current context is never used.",
  },
  examples: [
    {
      command: "harness canary report --from 2026-12-06 --context kore-vps",
      shows:
        "the counts of the single day 2026-12-06 as one JSON object, with its up, down and excluded minutes",
    },
    {
      command:
        "harness canary report --from 2026-12-01 --to 2026-12-07 --context kore-vps",
      shows: "one entry for each of the seven days, in date order",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the counts are printed as one JSON object, with an entry for each day",
    },
    {
      code: 1,
      meaning:
        "a flag is missing or not valid, or the log reader could not be read; the error names the fix",
    },
    {
      code: 2,
      meaning: "a usage error, such as an unknown flag",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "runs kubectl exec in the canary log reader pod of the named context to list and read its day files; writes no file and changes no log",
  },
  seeAlso: [],
};
