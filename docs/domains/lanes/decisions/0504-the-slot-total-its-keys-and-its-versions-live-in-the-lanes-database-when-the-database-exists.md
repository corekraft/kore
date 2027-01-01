---
status: accepted
scope: domain
summary: Lanes keeps the slot total, its keys and its versions in its database when the database exists, and the slot audit entry is written in the same transaction as the slot write. The flag lanes-weights stays off in every environment.
date: 2027-01-01
last-verified: 2027-01-01
---

# The slot total, its keys and its versions live in the Lanes database when the database exists

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [fix(lanes): the queue entries refuse two changed rows with one version in the database](https://github.com/corekraft/kore/issues/9941)

## Context

[The weights, the events and the audit trail live in the Lanes database when the database exists](0495-the-weights-the-events-and-the-audit-trail-live-in-the-lanes-database-when-the-database-exists.md)
moves them into the database. It does not name the slot total, its keys and its versions.

Until this record, the slot total, its keys and its versions stayed in memory.
A restart dropped them, and a second process could not see them.

## Decision

- With a database set, the slot total, its keys, its versions and its caller
  live in the database. With no database set, they stay in memory.
- A slot change writes its audit entry and its slot row in one database
  transaction. A failed write leaves neither row.
- A second board that writes the same slot version gets a stale version. The
  database refuses the second changed row with one version, and the board runs
  the write once more on the fresh entries.
- The flag `lanes-weights` holds the routes, not the choice of the store, and
  it stays off until its criteria in `apps/lanes/flags.yaml` hold.
- This record refines [The weights, the events and the audit trail live in the Lanes database when the database exists](0495-the-weights-the-events-and-the-audit-trail-live-in-the-lanes-database-when-the-database-exists.md).
  Its limit on the slots lifts when the database exists. With no database, the limit stays.

## Reason

- The durable rows keep the slot total and its keys across a restart.
  Without them, a restart dropped the slots, and a late change could replace a
  newer total.
- The audit entry and the slot row share one transaction, so the audit trail
  never names a change that is not there.
- Memory stays the fallback when there is no database, so a run with no
  database keeps the behaviour that main has.

## Consequences

- With a database set, a restart keeps the slot total, its keys and its versions.
- With no database set, a restart drops them, as main does.
- The flag `lanes-weights` stays off in every environment until its criteria in
  `apps/lanes/flags.yaml` hold.
