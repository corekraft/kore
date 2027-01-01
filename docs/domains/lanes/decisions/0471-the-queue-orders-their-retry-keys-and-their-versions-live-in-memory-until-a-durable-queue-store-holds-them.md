---
status: accepted
scope: domain
summary: The queue orders of Lanes, their retry keys and their versions live in memory. The flag lanes-weights stays off until a durable queue store holds them, except a measured run in a throwaway namespace of kore-local, whose log says that a restart drops the orders, the weight keys and the versions.
date: 2026-12-29
last-verified: 2026-12-29
---

# The queue orders, their retry keys and their versions live in memory until a durable queue store holds them

Source: [Lanes charter](../CHARTER.md#what-it-offers)

## Context

An envoy orders the queue of its product with a key and the version that the
order starts from. The order, its key and its version sit in the queue store of
Lanes. The wired queue store is in memory, so a restart drops them. A late
order from before a restart can then arrive with version 0 and replace a newer
order.

## Decision

- The queue orders, their retry keys and their versions live in memory. They
  last only until a restart of Lanes.
- The flag lanes-weights stays off in every environment, except a measured run
  in a throwaway namespace of kore-local, until a durable queue store holds the
  queue orders, their retry keys and their versions. The reason is the measured
  run on kore-local of 12-30, before the durable store lands. The flag stays off
  on main and in every other environment. The log of that run says that a
  restart drops the orders, the weight keys and the versions.
- This record is the limit that the activation criteria of lanes-weights name.
- The limit of this record lifts for the queue orders, their retry keys and their versions when the database exists, as [The queue orders, their retry keys and their versions live in the Lanes database when the database exists](0492-the-queue-orders-their-retry-keys-and-their-versions-live-in-the-lanes-database-when-the-database-exists.md) records.
- This record also refines [A late weight call is refused by its key and version, and both last until a restart](0407-a-late-weight-call-is-refused-by-its-key-and-version-and-both-last-until-a-restart.md).
- This record also refines [Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands](0451-lanes-streams-events-as-server-sent-events-that-resume-by-last-event-id-and-keeps-them-in-memory-until-the-database-of-lanes-lands.md).

## Reason

- A durable queue store is a separate change. This step ships the envoy order
  with its contract, its refusals and its tests.
- Keeping the flag off prevents a caller from relying on an order that a
  restart drops, until the durable store removes the limit.

## Consequences

- Until a durable queue store holds them, a restart drops the queue orders,
  their retry keys and their versions. A late order from before the restart can
  start again at version 0.
- The contract and the refusal of a reused key say that keys and versions last
  only until a restart.
