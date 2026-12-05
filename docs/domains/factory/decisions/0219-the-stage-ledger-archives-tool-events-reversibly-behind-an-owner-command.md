---
status: proposed
summary: The stage ledger's tool.start and tool.end events older than a cutoff day move to a gzip archive beside the ledger, through one owning command, reversibly; every reader still gets the same events in the same order, and an interrupted move fails closed until the next run finishes it. This is the one exception to the append-only rule for the stage ledger.
date: 2026-12-05
last-verified: 2026-12-05
---

# ADR 0219: The stage ledger archives tool events reversibly, behind an owner command

Source: [issue #3375](https://github.com/corekraft/kore/issues/3375)

Refines: the append-only rule of [AGENTS.md](../../../../AGENTS.md#safety), for `.kore/state/ledger.jsonl` only.

## Context

The stage ledger grew to about 179 MB of about 678,000 events in three weeks.
Tool events are most of its bytes, and a read of the whole file takes longer
than a delivery step can wait. The append-only rule says the ledger is written
only through its owning script and never edited by hand. Removing events from
the live file was not possible without a rule for that.

## Decision

1. `harness ledger archive <date>` moves each `tool.start` and `tool.end` event
   whose time is before the start of that UTC day into
   `ledger.archive-<date>.jsonl.gz` beside the ledger. Every other event stays.
   The date is required; there is no default and no time of day.
   `harness ledger restore` puts every archived event back in its place.
   Nothing is deleted: a replaced file is renamed, and a restored archive is
   kept under a `.restored-<time>` name. A run for a date that already has an
   archive writes the new archive, which holds every event of the earlier one,
   and renames the earlier file to a `.superseded-<time>` name. No run
   overwrites or shortens an archive file, in any order of cutoffs, repeated
   runs or restores.
2. Each archived line records its position in the full history. A reader
   places the archived events back among the live lines by that position, so
   every read returns the same events in the same order as before the archive.
3. A read opens the archive only when a query can match an archived event: a
   query of a tool kind, or one with no kind, that does not start after the
   cutoff. A query limited to another kind, or wholly after the cutoff, does
   not open it. The backup copy reads the full history, archived events
   included.
4. A run holds an archive lock for its whole length, so two runs cannot
   overlap. The commit holds the append lock, so an append by a writer that takes
   the same lock while the ledger is replaced is kept, not lost. The written archive is read back from
   disk, and it must hold exactly the events being moved, in order, and give
   back the ledger's events in their order, before the ledger is replaced. A
   check that fails stops the run, and the ledger is left unchanged.
5. The commit writes a marker, `ledger.jsonl.committing`, for the time between
   the first rename and the last. A read that finds the marker waits briefly,
   then fails with a message that names the recovery step. Every archive or
   restore run first finishes or abandons an interrupted run, and then removes
   the marker. An interrupted run never shows an event twice.
6. The append-only guard names the archive files as append-only too, so that a
   hand `rm` or `mv` of the only copy of archived events is refused.

## Consequences

- The stage ledger is no longer strictly append-only: one owning command
  rewrites it. The rule for every other writer is unchanged.
- A harness bundle built before this change takes no append lock. Such a
  writer can append an event between the commit's read of the tail and its
  rename, and that event is then dropped. So every harness checkout that
  shares the ledger must be built from this change, and no other ledger
  writer may run while an archive or restore runs. This is an operating
  condition for the owner, not something the commit detects.
- An unfiltered read costs about the same as before. A read of a single kind,
  or of a window after the cutoff, is several times faster. A tool-kind read
  is no slower on the measured synthetic ledger.
- Two files cannot be replaced in one step, so a commit has a short window
  where readers wait, and a crash inside it fails the reads closed until the
  next archive or restore run. The archive, the marker and the copy kept under
  a `.superseded-` or `.restored-` name are the only copies while that runs.
- The dry run checks the moved events in memory. The commit reads the written
  archive back from disk and checks it, so a discrepancy stops the run before
  the ledger is changed. A failure once the commit has started, before or after
  the ledger is replaced, is not "left as it was": the marker stays, reads fail
  closed, and a rerun of
  `harness ledger archive <cutoff>` or `harness ledger restore` finishes the run.
