// The help record for `harness capability status`, kept beside the command it documents (ADR 0193, #2281).
import type { CommandHelp } from "../runtime/index.js";

/** The help record for `capability status`: writes or checks each capability's status from its evidence. */
export const statusHelp: CommandHelp = {
  purpose:
    "Reads every domain's CAPABILITIES.md and sets each capability's status from its evidence: decided from a closed decision item or an accepted ADR in decided-by; contract from a merged contract item; built from a flag declared in code, or for a flag: none capability from merged impl items; proven from a confirmed live run in vps; live from a flag activated in vps. Local evidence never counts above built (ADR 0188). A capability with no decided evidence, or a CAPABILITIES file with a problem, is refused in every mode.",
  when: "After a decision, contract, implementation or live run merges, to bring each capability's status up to its evidence. With --check, in a check that fails when a file no longer holds the status its evidence gives.",
  whenNot:
    "To change a capability's title, flag, items or environments: edit its CAPABILITIES.md by hand. The status token is the only field this command writes.",
  flags: {
    write:
      "Rewrite the status token of each capability whose evidence differs from its file. It changes nothing else in the file, and writes nothing when nothing differs.",
    check:
      "Fail with exit 1 when any capability's status differs from its evidence. It writes nothing.",
  },
  examples: [
    {
      command: "harness capability status",
      shows:
        "each capability as domain/id with its status, the status it would change to, and the count that would change",
    },
    {
      command: "harness capability status --write",
      shows:
        "the status tokens it rewrote and the CAPABILITIES.md files they are in, or up to date",
    },
    {
      command: "harness capability status --check",
      shows:
        "up to date with exit 0, or the capabilities that differ on stderr with exit 1",
    },
    {
      command: "harness capability status --json",
      shows:
        "mode, capabilities, written and problems as one JSON object on stdout when the run passes",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every status holds its evidence, or --write rewrote the ones that did not; a read-only run with differences still exits 0",
    },
    {
      code: 1,
      meaning:
        "a CAPABILITIES file has a problem, or a capability has no decided evidence (nothing is written in any mode); or --check found a difference",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "with --write, rewrites the status token of each capability whose evidence differs in its CAPABILITIES.md; by default and with --check it reads the tree, the forge, the ledger and the idea records, and writes nothing",
  },
  seeAlso: ["flag audit", "hook kb-check"],
};
