---
status: accepted
summary: The stage ledger's tool.start and tool.end events older than a cutoff day move to a gzip archive beside the ledger, through one owning command, reversibly; every reader still gets the same events in the same order, and an interrupted move fails closed until the next run finishes it. This is the one exception to the append-only rule for the stage ledger.
date: 2026-12-05
last-verified: 2026-12-05
---

# ADR 0221: The stage ledger archives tool events reversibly, behind an owner command

Source: [issue #3375](https://github.com/corekraft/kore/issues/3375)

Refines: the append-only rule of [AGENTS.md](../../../principles/safety/README.md), for `.kore/state/ledger.jsonl` only.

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
7. The one real archive run is behind the `ledger-archive` harness flag. The
   flag is declared in `infra/catalog/flags.yaml` for `local` only, and the local
   overlay `infra/environments/local/environment.yaml` sets it to `false`; no
   overlay turns it on. With the flag off, `harness ledger archive <date>` without
   `--dry-run` refuses before it opens the ledger or takes a lock. It exits 1 and
   names the flag and the command that turns it on, `harness flag activate
ledger-archive --environment local`, which rewrites the overlay entry and
   records a `flag.activated` event, and only after a recorded verification
   outcome for the flag or an owner waiver. Editing the overlay by hand is not
   the route. A dry run needs no flag. The flag is read only by that command: no
   read, no append, and no restore consults it, so turning it off never hides or
   strands an archived event. The flag does not change the ledger's format, so an
   archive made with it on is read and restored whatever it says later.

## Consequences

- The stage ledger is no longer strictly append-only: one owning command
  rewrites it. The rule for every other writer is unchanged.
- With the flag off and no archive file, an append still takes the append
  lock, and a read still lists the directory for an archive. This is the one
  place the flag does not give main's behaviour exactly. A writer cannot know
  an archive run is possible without taking the lock, and a writer that skipped
  it could lose an event in a run the owner starts later. The appended bytes and
  the events read are the same as on main; the only difference is the
  `ledger.jsonl.appending` file that exists for the length of one append.
- A dry run takes the archive lock for its length, as a real run does, so its
  report is taken while no other archive or restore runs. It writes no archive
  and changes no ledger byte; its one write is the lock file it creates and
  removes.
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
