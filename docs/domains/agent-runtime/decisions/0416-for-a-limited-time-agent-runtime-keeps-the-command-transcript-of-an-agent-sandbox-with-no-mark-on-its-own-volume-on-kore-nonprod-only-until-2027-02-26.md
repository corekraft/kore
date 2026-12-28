---
status: accepted
summary: On kore-nonprod only, until 2027-02-26, the service keeps the command transcript of each agent sandbox with no mark on its own retained volume for 14 days, not in SeaweedFS, and refuses a new start when that disk is full.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0416: For a limited time, agent-runtime keeps the command transcript of an agent sandbox with no mark on its own volume, on kore-nonprod only, until 2027-02-26

Source: [`docs/domains/agent-runtime/CHARTER.md` § Invariants](../CHARTER.md#invariants)

Refines:

- [Agents run in throwaway Kata Containers agent sandboxes on Kubernetes, and tokens stay outside the sandbox](../../../decisions/0316-agents-run-in-throwaway-kata-containers-agent-sandboxes-on-kubernetes-and-tokens-stay-outside-the-sandbox.md). This record changes what it says of the transcript and of the OpenTelemetry data of an unmarked agent sandbox.
- [While the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md). This record does not except it. This record refines it. The file store is the adapter for an unmarked agent sandbox, and a marked one keeps the rule.
- [agent-runtime keeps its records and the state of each ticket in its own PostgreSQL database](0411-agent-runtime-keeps-its-records-and-the-state-of-each-ticket-in-its-own-postgresql-database.md). This record excepts its sentence that transcripts go to SeaweedFS. Its sentence that the database never holds a transcript stays.

## Context

No archive adapter exists on main. So no agent sandbox with no mark starts on kore-nonprod, and an API agent cannot use the service. The ticket [agent-runtime keeps the transcript of an agent sandbox with no mark on its own volume for a limited time](https://github.com/corekraft/kore/issues/9228) asks for an interim. The interim lasts until the adapter exists.

The charter names SeaweedFS as the destination of a transcript. The full route to that destination is [feat(agent-runtime): the archive of one agent sandbox, a transcript object and a telemetry confirmation](https://github.com/corekraft/kore/issues/7390). That issue stays open and is the way out of this interim.

## Decision

For a limited time, on kore-nonprod only, and for kore-local (the standing environment and a throwaway proof run) with made-up data only:

1. The service keeps the command transcript of each agent sandbox with no mark on its own retained volume. The transcript does not go to SeaweedFS.
2. The volume is one disk with no copy.
3. The service keeps each transcript for 14 days. A timed deletion then removes it.
4. Only the service reads a transcript. Only the operator client of the same suborg reads it. The named person of a marked agent sandbox reads nothing.
5. An agent sandbox with a mark writes no transcript to this volume. Its behaviour does not change.
6. The service has no telemetry sender. The state of the service says so. Nothing in the service or in this record reports a telemetry confirmation.
7. A full disk refuses a new start with a clear error. The service raises an alert. No transcript is lost without a message. The service never removes a younger transcript to make room.
8. The flag that turns this interim on is off at the merge of this record. It turns on first in kore-local, for the proof run in the stages below. Then it turns on in kore-nonprod, and only after those stages.
9. The interim ends on 2027-02-26. The way out is [feat(agent-runtime): the archive of one agent sandbox, a transcript object and a telemetry confirmation](https://github.com/corekraft/kore/issues/7390). The full route stays open.
10. The change that adds the volume names the claim and the release that owns it in this record. That release installs the claim before the service starts. The claim stays when the pod or the service release goes.
11. A task for an agent sandbox without a mark carries no secret.

### Rules and what the interim does

The interim file store is an adapter for an unmarked agent sandbox.

The rule [while the service has no archive adapter, a marked agent sandbox ends with no archive and no unmarked one starts](0375-while-the-service-has-no-archive-adapter-a-marked-agent-sandbox-ends-with-no-archive-and-no-unmarked-one-starts.md) stays whole. It is not an exception.

For a marked agent sandbox the service still counts as having no adapter. Each end of one runs as that record says.

[agent-runtime keeps its records and the state of each ticket in its own PostgreSQL database](0411-agent-runtime-keeps-its-records-and-the-state-of-each-ticket-in-its-own-postgresql-database.md) has one exception.

Its sentence "Transcripts go to SeaweedFS" does not apply on kore-nonprod. Its sentence "The database never holds a transcript" stays. The retained volume is not the database.

The exceptions to the rules below apply on kore-nonprod only, and to kore-local (the standing environment and a throwaway proof run) with made-up data. They end on 2027-02-26:

- [The charter line "An archive at the end. The transcript goes to SeaweedFS"](../CHARTER.md#what-it-offers): the transcript of an agent sandbox with no mark goes to the service's own retained volume instead.
- [The charter line "Data protection keeps the transcripts in SeaweedFS."](../CHARTER.md#next-to-other-domains): data protection keeps no transcript of an agent sandbox with no mark.
- [Each claim that keeps its data has a backup](../../../principles/safety/restore-drills-prove-each-backup.md) (the copy rule of the restore drill principle). The transcript volume has one disk and no copy.
- [Restore drills prove each backup](../../../principles/safety/restore-drills-prove-each-backup.md): no backup of the transcript volume exists, so no restore drill proves one. The 14-day deletion of a transcript runs without a gate, because no backup of that volume exists.
- [Data outlives its workload](../../../principles/safety/data-outlives-its-workload.md): the only exception is the deletion of a transcript after 14 days, with no explicit purge. The volume stays when the pod or the release goes. A test shows it.
- [The charter line "OpenTelemetry data goes to the telemetry stack before the agent sandbox ends"](../CHARTER.md#what-it-offers). The OpenTelemetry data of an agent sandbox with no mark does not go to the telemetry stack. The ticket that builds the sender is [agent-runtime: an agent sandbox sends its OpenTelemetry data to the telemetry stack](https://github.com/corekraft/kore/issues/9235).

### Archive first

The charter rule [Archive first](../CHARTER.md#invariants) says that an agent sandbox ends only after the archive check passes. For an agent sandbox with no mark in this interim, the archive is the transcript, and the transcript alone confirms it. The telemetry is not part of that confirmation.

## Consequences

- A failed disk loses the transcripts that the timed deletion has not yet removed. The loss is at most 14 days of transcripts.
- A reader gets a transcript only through the service, with the operator client of the same suborg.
- The state says "no telemetry sender". Nothing in the service reports a telemetry confirmation.
- A full disk refuses the new start, and the service raises an alert. The alert is the only signal. The service removes no transcript to make room.
- A person loses the traces and metrics of the work inside an unmarked agent sandbox. The transcript stays.

## Stages and proof

The flag is off at the merge. Each stage needs the stage before it.

1. Stage 1, tests. Before the flag turns on in kore-local, these tests pass:
   - a test that the service masks a transcript before it stores it, and that a size limit holds
   - a test that a failed write does not confirm the archive
   - a test that the adapter confirms only after it reads back the size and the hash
   - a test that a different client and the named person of a marked agent sandbox read nothing
   - a test of the deletion after 14 days
   - a test that a full disk refuses a new start, raises an alert and removes no transcript
   - a test that the retained volume keeps its transcripts when the pod or the release goes
   - a test that, for delete, for the warm pool and for a marked start, a marked agent sandbox behaves as before
2. Stage 2, kore-local proof. Turn the flag on in kore-local. Record one run that shows an agent sandbox with no mark answers a command. The run also shows that the operator client reads its transcript.
3. Stage 3, kore-nonprod. Turn the flag on in kore-nonprod only after the record holds the stage 2 run.
4. Stage 4, kore-nonprod proof. Record a run on kore-nonprod that shows the same as stage 2.

## Dated change: 2026-12-28

From 2026-12-28 the exception also covers the standing kore-local environment, not only the proof run there. On kore-local it uses made-up data only, and a stand-in replaces Claude only. The end date stays 2027-02-26. All other rules of this record stay as written.

The change that adds the volume names the claim and the release that owns it. The claim is `agent-runtime-transcripts`, and it is in the resources release of agent-runtime, `kore-agent-runtime-resources` (chart `apps/agent-runtime/charts/resources`), which is ready before the workload release `kore-agent-runtime`. The change that adds the volume adds that release. The claim stays when the pod or a release goes.
