import type { CommandHelp } from "../runtime/index.js";

export const backfillHelp: CommandHelp = {
  purpose:
    "Prints the capability entries of one domain from its CAPABILITIES.md, one line for each entry: its id, a tab, then its title, sorted by id. Each entry is read from the repository's files; no other file is read.",
  when: "To see which capabilities a domain's CAPABILITIES.md holds before you backfill, rename or check them, for example before you add a capability to a domain that already has entries.",
  whenNot:
    "To change a capability's title, status, flag or items: edit its CAPABILITIES.md by hand. To write a status token from its evidence, use harness capability status.",
  flags: {
    entries:
      "The domain whose capability entries to print, such as alpha. The domain must have a docs/domains/<domain>/CAPABILITIES.md file.",
  },
  examples: [
    {
      command: "harness capability backfill --entries factory",
      shows:
        "one line for each capability of the factory domain: its id, a tab, then its title, sorted by id",
    },
    {
      command: "harness capability backfill --entries platform",
      shows:
        "the line The domain platform has no capability entries, and exit 0, when the domain's CAPABILITIES.md holds an empty capabilities list",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the entries were printed, or the domain has none",
    },
    {
      code: 1,
      meaning:
        "no run mode was given, the domain has no CAPABILITIES.md file, or its CAPABILITIES.md has a problem; the reason is on stderr",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the repository tree and the domain's CAPABILITIES.md; writes nothing",
  },
  seeAlso: ["capability status"],
};
