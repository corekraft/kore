---
status: accepted
scope: domain
summary: Lanes keeps the weights, the events and the audit trail in its database when the database exists, so the limits of The event store and the slot event stream and A late weight call is refused by its key and version, and both last until a restart lift for them. The flag lanes-weights stays off in every environment.
date: 2027-01-01
last-verified: 2027-01-01
---

# The weights, the events and the audit trail live in the Lanes database when the database exists

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): keep weights, audit entries and events in the database of Lanes](https://github.com/corekraft/kore/issues/8624)

## Context

[Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands](0451-lanes-streams-events-as-server-sent-events-that-resume-by-last-event-id-and-keeps-them-in-memory-until-the-database-of-lanes-lands.md)
keeps the events in memory, and [A late weight call is refused by its key and version, and both last until a restart](0407-a-late-weight-call-is-refused-by-its-key-and-version-and-both-last-until-a-restart.md)
keeps the weight keys and versions in memory. Both limits last until a restart.

With a database, the weight store, the event store and the audit store keep
their rows in PostgreSQL. With no database, they stay in memory.

## Decision

- A database replaces memory for the weights, the events and the audit trail.
- The flag `lanes-weights` holds the routes, not the choice of the store, and
  it stays off until its criteria in `apps/lanes/flags.yaml` hold.
- This record refines [Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands](0451-lanes-streams-events-as-server-sent-events-that-resume-by-last-event-id-and-keeps-them-in-memory-until-the-database-of-lanes-lands.md)
  and [A late weight call is refused by its key and version, and both last until a restart](0407-a-late-weight-call-is-refused-by-its-key-and-version-and-both-last-until-a-restart.md).
  Their limits lift when the database exists, because the rows survive a
  restart. With no database, their limits stay.

## Reason

- The durable rows lift the limits of the events and of the weight keys and
  versions: a restart drops neither with a database.
- Memory stays the fallback when there is no database, so a run with no
  database keeps the behaviour that main has.
- Keeping the flag off until its criteria hold keeps the activation of the
  routes separate from the choice of the store.

## Consequences

- With a database set, a restart drops no weight, event or audit row.
- With no database set, a restart drops every in-memory weight, event and
  audit row, as main does.
- The flag `lanes-weights` stays off in every environment until its criteria in
  `apps/lanes/flags.yaml` hold.
