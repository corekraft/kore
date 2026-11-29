// The help record of `proof slots`, split out of the command so each module stays under the file-size limit.
import type { CommandHelp } from "../runtime/index.js";

export const proofSlotsHelp: CommandHelp = {
  purpose:
    "Prints the order in which rehearsed flags take a kore-vps bring-up (ADR 0194). A flag qualifies only with a passing rehearsal at its current head, the head of its one open pull request. Flags go in lanes-ready order, since no ranking file exists yet; two or three flags share one bring-up only when their chains share no file and no edge and their rendered objects are disjoint, and the rehearsal record holds no rendered objects yet, so every bring-up is one flag. A shared bring-up that fails is re-run one at a time in the order printed. Each flag left out is named with its reason.",
  when: "When choosing which rehearsed flags to prove live on kore-vps next, before any cluster bring-up.",
  whenNot:
    "When a flag needs its rehearsal first: run harness proof rehearse for it, then rerun this command. It never runs a rehearsal, renders or touches a cluster.",
  flags: {},
  examples: [
    {
      command: "harness proof slots",
      shows:
        "each bring-up in order, one flag per line unless the flags may share a bring-up, then the flags not in a slot with the reason each one takes none",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the order was read and printed, including when no flag takes a slot yet",
    },
    {
      code: 1,
      meaning:
        "refused before the order could be read: GitHub, the work graph, the ranking, the capability records or a rehearsal record could not be read; the message names the fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the capability records, the open issues and pull requests through gh, bd's priorities, the ranking and the rehearsal records under .kore/rehearsal; writes nothing",
  },
  seeAlso: ["proof rehearse", "queue lanes-ready"],
};
