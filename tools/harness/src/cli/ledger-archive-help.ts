import type { CommandHelp } from "../runtime/index.js";

export const archiveHelp: CommandHelp = {
  purpose:
    "Moves the tool.start and tool.end events older than a cutoff date out of the stage ledger into a compressed archive beside it, named for the cutoff. Every other event stays in the ledger, in its order. Nothing is deleted: an archived event is put back by ledger restore. A later read still returns the archived events in the same order, so the list, flow and toil figures do not change; a read of other kinds, or of a time after the cutoff, does not open the archive.",
  when: "When the stage ledger is too large to read in time, and the tool events older than a day are no longer needed in the ledger itself.",
  whenNot:
    "To remove events for good: nothing here deletes them. To put archived events back: use ledger restore. Run a dry run first, with --dry-run, to see the events and bytes the archive would move; it writes nothing.",
  operand:
    "The cutoff date as YYYY-MM-DD. Events older than the start of that day (UTC) move to the archive. Required: there is no default cutoff, and a time of day is refused.",
  flags: {
    "dry-run":
      "Reports the events and bytes the archive would move, and the sizes before and after, and writes nothing. It needs no ledger-archive flag.",
    ledger:
      "The ledger file to archive, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command: "harness ledger archive 2026-11-26 --dry-run",
      shows:
        "the events and bytes a cutoff of 2026-11-26 would move, printed as a dry run, with nothing written",
    },
    {
      command: "harness ledger archive 2026-11-26",
      shows:
        "the tool events before 2026-11-26 moved to the archive, and the ledger rewritten without them",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the archive is made, or the dry run is printed; the sizes before and after are printed, or the report under --json",
    },
    {
      code: 1,
      meaning:
        "the archive is not made, and the ledger is left as it was only if the failure came before the commit started: the ledger-archive flag is off, so the real run is refused and names harness flag activate ledger-archive --environment local, the owner's command once a verification outcome is recorded or a waiver is given; the archive failed its read-back check, a write failed, or another ledger write holds the ledger. A failure once the commit has started, before or after the ledger is replaced, leaves the commit marker ledger.jsonl.committing in place, and reads fail until the run is finished. Rerun harness ledger archive <cutoff> with the same cutoff, or run harness ledger restore to put every archived event back; either finishes the interrupted run first.",
    },
    {
      code: 2,
      meaning:
        "no cutoff date is given, or the date is not a calendar day such as 2026-11-26",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "moves the tool events older than the cutoff from the ledger into the archive file beside it. A real run is refused unless the ledger-archive flag is on in the local overlay, which ships false and is turned on only by harness flag activate ledger-archive --environment local after a recorded verification outcome or an owner waiver; a dry run needs no flag, and under --dry-run nothing changes. The archive is written, read back from disk and checked against the events it moves before the ledger is replaced; the ledger is replaced only after that check passes. A run for a date that already has an archive keeps the earlier file under a .superseded- name. Every harness checkout that shares the ledger must be built from this change, and no other ledger writer may run during the run: a writer built before it takes no append lock and can lose an event appended during the commit.",
  },
  seeAlso: ["ledger restore", "ledger list"],
};

export const restoreHelp: CommandHelp = {
  purpose:
    "Puts every archived event back into the stage ledger, in the place it was written, from the archive made by ledger archive. The ledger then holds the events it held before archiving, in the same order. The archive is kept beside the ledger under a name ending in .restored-<time>, so nothing is deleted.",
  when: "When an archived event is needed in the ledger itself, or to undo an archive.",
  whenNot:
    "To see archived events without putting them back: ledger list reads them from the archive. To archive again: ledger archive, with a cutoff date.",
  flags: {
    "dry-run":
      "Reports the events that would be put back and the bytes, and writes nothing.",
    ledger:
      "The ledger file to restore into, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command: "harness ledger restore --dry-run",
      shows:
        "the archived events that a restore would put back, with nothing written",
    },
    {
      command: "harness ledger restore",
      shows:
        "every archived event put back into the ledger in its place, and the archive kept under a .restored-<time> name",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the events are put back, or the dry run is printed, or nothing is archived and there is nothing to restore",
    },
    {
      code: 1,
      meaning:
        "the events are not put back, and the ledger is left as it was only if the failure came before the commit started: a write failed, or another ledger write holds the ledger. A failure once the commit has started, before or after the ledger is replaced, leaves the commit marker ledger.jsonl.committing in place, and reads fail until the run is finished. Rerun harness ledger restore: it finishes the interrupted run first, and the ledger then holds every archived event.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "writes the archived events back into the ledger in their places and renames the archive to a .restored-<time> name. Under --dry-run nothing changes. Every harness checkout that shares the ledger must be built from this change, and no other ledger writer may run during the restore: a writer built before it takes no append lock and can lose an event appended during the commit.",
  },
  seeAlso: ["ledger archive", "ledger list"],
};
