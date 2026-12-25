---
status: accepted
summary: On kore-nonprod only, until 2027-02-26, the service keeps the command transcript of each agent sandbox with no mark on its own retained volume for 14 days, not in SeaweedFS, and refuses a new start when that disk is full.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0412: For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26

Source: [`docs/domains/agent-runtime/CHARTER.md` § Invariants](../CHARTER.md#invariants)

## Context

No archive adapter exists on main. So no agent sandbox with no mark starts on kore-nonprod, and an API agent cannot use the service. The ticket [agent-runtime keeps the transcript of an agent sandbox with no mark on its own volume for a limited time](https://github.com/corekraft/kore/issues/9228) asks for an interim. The interim lasts until the adapter exists.

The charter names SeaweedFS as the destination of a transcript. The full route to that destination is [the adapter route, issue 7390](https://github.com/corekraft/kore/issues/7390). That issue stays open and is the way out of this interim.

## Decision

For a limited time, on kore-nonprod only:

1. The service keeps the command transcript of each agent sandbox with no mark on its own retained volume. The transcript does not go to SeaweedFS.
2. The volume is one disk with no copy.
3. The service keeps each transcript for 14 days. A timed deletion then removes it.
4. Only the service reads a transcript. Only the operator client of the same suborg reads it. The named person of a marked agent sandbox reads nothing.
5. An agent sandbox with a mark writes no transcript to this volume. Its behaviour does not change.
6. The service has no telemetry sender. The state of the service says so. Nothing in the service or in this record reports a telemetry confirmation.
7. A full disk refuses a new start with a clear error. The service raises an alert. No transcript is lost without a message. The service never removes a younger transcript to make room.
8. The flag that turns this interim on is off at the merge of this record. It is on only in kore-nonprod.
9. The interim ends on 2027-02-26. Its way out is the full route, issue 7390.

### Rules and what the interim does

The interim file store is an adapter for an unmarked agent sandbox.

The rule [while the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md) stays whole. It is not an exception.

For a marked agent sandbox the service still counts as having no adapter. Each end of one runs as that record says.

[agent-runtime keeps its records and the state of each ticket in its own PostgreSQL database](0411-agent-runtime-keeps-its-records-and-the-state-of-each-ticket-in-its-own-postgresql-database.md) has one exception.

Its sentence "Transcripts go to SeaweedFS" does not apply on kore-nonprod. Its sentence "The database never holds a transcript" stays. The retained volume is not the database.

The exceptions to the rules below each apply only on kore-nonprod and end on 2027-02-26:

- [The charter line "An archive at the end. The transcript goes to SeaweedFS"](../CHARTER.md#what-it-offers): the transcript of an agent sandbox with no mark goes to the service's own retained volume instead.
- [The charter line "Data protection keeps the transcripts in SeaweedFS."](../CHARTER.md#next-to-other-domains): data protection keeps no transcript of an agent sandbox with no mark.
- [Each claim that keeps its data has a backup](../../../principles/safety/restore-drills-prove-each-backup.md) (the copy rule of the restore drill principle). The transcript volume has one disk and no copy.
- [Restore drills prove each backup](../../../principles/safety/restore-drills-prove-each-backup.md): no backup of the transcript volume exists, so no restore drill proves one.
- [Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md): the only exception is the deletion of a transcript after 14 days, with no explicit purge. The volume stays when the pod or the release goes. A test shows it.

## Consequences

- A failed disk loses the transcripts that the timed deletion has not yet removed. The loss is at most 14 days of transcripts.
- A reader gets a transcript only through the service, with the operator client of the same suborg.
- The state says "no telemetry sender". Nothing in the service reports a telemetry confirmation.
- A full disk refuses the new start, and the service raises an alert. The alert is the only signal. The service removes no transcript to make room.

## Proof required before the flag turns on

These tests and runs must pass before the flag turns on in kore-nonprod:

- a test that the service masks a transcript before it stores it, and that a size limit holds
- a test that a failed write does not confirm the archive
- a test that the adapter confirms only after it reads back the size and the hash
- a test that a different client and the named person of a marked agent sandbox read nothing
- a test of the deletion after 14 days
- a test that a full disk refuses a new start, raises an alert and removes no transcript
- a test that the retained volume keeps its transcripts when the pod or the release goes
- a test that, for delete, for the warm pool and for a marked start, a marked agent sandbox behaves as before
- a recorded run on kore-local that shows an agent sandbox with no mark answers a command, and that the operator client reads its transcript
- a recorded run on kore-nonprod that shows the same
