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
   kept under a `.restored-<time>` name.
2. Each archived line records its position in the full history. A reader
   places the archived events back among the live lines by that position, so
   every read returns the same events in the same order as before the archive.
3. A read opens the archive only when a query can match an archived event: a
   query of a tool kind, or one with no kind, that does not start after the
   cutoff. A query limited to another kind, or wholly after the cutoff, does
   not open it. The backup copy reads the full history, archived events
   included.
4. A run holds an archive lock for its whole length, so two runs cannot
   overlap. The commit holds the append lock, so an append made while the
   ledger is replaced is kept, not lost. The archive is checked against the
   ledger before the ledger is replaced.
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
- An unfiltered read costs about the same as before. A read of a single kind,
  or of a window after the cutoff, is several times faster. A tool-kind read
  is no slower on the measured synthetic ledger.
- Two files cannot be replaced in one step, so a commit has a short window
  where readers wait, and a crash inside it fails the reads closed until the
  next archive or restore run. The archive, the marker and the copy kept under
  a `.superseded-` or `.restored-` name are the only copies while that runs.
- The dry run and the commit verify the archive against the ledger, so a
  discrepancy stops the run before the ledger is changed.
