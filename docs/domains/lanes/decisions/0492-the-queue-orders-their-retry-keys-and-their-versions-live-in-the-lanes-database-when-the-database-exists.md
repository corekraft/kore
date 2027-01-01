---
status: accepted
scope: domain
summary: Lanes keeps the queue orders, their retry keys and their versions in its database when the database exists, so the limit of The queue orders, their retry keys and their versions live in memory until a durable queue store holds them lifts for them. The flag lanes-weights stays off in every environment.
date: 2026-12-31
last-verified: 2026-12-31
---

# The queue orders, their retry keys and their versions live in the Lanes database when the database exists

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): keep queue orders, slots and grant times in the Lanes database](https://github.com/corekraft/kore/issues/9375)

## Context

[The queue orders, their retry keys and their versions live in memory until a durable queue store holds them](0471-the-queue-orders-their-retry-keys-and-their-versions-live-in-memory-until-a-durable-queue-store-holds-them.md)
keeps the queue orders, their retry keys and their versions in memory, and
keeps the flag lanes-weights off until a durable queue store holds them. This
change adds the durable queue store in the table `queue_entries`.

## Decision

- This record refines [The queue orders, their retry keys and their versions live in memory until a durable queue store holds them](0471-the-queue-orders-their-retry-keys-and-their-versions-live-in-memory-until-a-durable-queue-store-holds-them.md).
  Its limit lifts for the queue orders, their retry keys and their versions
  when the database exists, because the durable queue store holds them in the
  table `queue_entries`, with each order's product, leaves, reason, key, version
  and changed flag.
- When the database exists and the flag lanes-weights is on, the queue store
  reads and writes only the database, with no copy in memory. Version 1 stays
  after the flag goes off and on again, and after a restart, and an order at
  version 0 is refused as a stale version.
- When the database exists and the flag lanes-weights is off, the queue store
  refuses reads and appends with `QueueStoreRefused`, runs no SQL and keeps no
  copy in memory. The queues routes check the flag first and answer 404, as
  they do with no database. If the flag goes off during a call, one handler
  answers 503 with the code `not-enabled`.
- The refusal says to ask lanes-lead about lanes-weights. The flag stays off
  here until its criteria in `apps/lanes/flags.yaml` hold.
- When no database is set, the queue store uses memory, as main does.
- The flag lanes-weights stays off in every environment.

## Reason

- The memory copy served nobody. Two stores side by side let an empty database
  reset the version and let a late order at version 0 replace a newer order in
  memory.
- The database alone keeps the version and the retry key after a flag change
  and after a restart when the database exists.
- Keeping the flag off in every environment keeps the activation criteria
  separate from this change.

## Consequences

- With a database set, the queue orders, their retry keys and their versions
  survive a restart while the flag lanes-weights is on.
- With a database set and the flag lanes-weights off, the queue store refuses
  reads and appends, the queues routes answer 404, and a flag that goes off
  during a call makes one handler answer 503 with the code `not-enabled`.
- With no database set, a restart drops the queue orders, their retry keys and
  their versions, as main does.
