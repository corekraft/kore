---
status: accepted
scope: domain
summary: A weight call carries an Idempotency-Key and the version it starts from. Lanes keeps one key space for the whole board, refuses a stale version with 409, and keeps keys and versions in memory, so both last only until a restart.
date: 2026-12-24
last-verified: 2026-12-24
---

# A late weight call is refused by its key and version, and both last until a restart

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): a late retry of a weight call never sets an older weight again](https://github.com/corekraft/kore/issues/8631)

## Context

A late retry of an earlier weight call can set an older weight again. The
advisor decision on the ticket is in a comment of [feat(lanes): the audit store, and one audit entry for each change of a weight](https://github.com/corekraft/kore/issues/7551#issuecomment-7987616874).
Every operation must be safe to retry, so the route needs a way to tell a
repeat from a new change, and a way to refuse a call that starts from an old
weight.

The wired store of weights is in memory. Nothing survives a restart of Lanes.

## Decision

- A weight call carries an `Idempotency-Key` header of 1 to 64 characters, and
  the field `version`, the version of the product's weight that the change
  starts from.
- `GET /weights` returns the version of each product. The version counts the
  changed entries of the product.
- A repeat of a completed key with the same content gets 204 and writes
  nothing.
- A new key with a version that is not current gets 409 with the code
  version-stale, and writes nothing.
- A second use of a key with other content gets 400 with the code bad-request,
  and the refusal says "key reused".
- Lanes keeps one key space for the whole board. A key does not belong to its
  caller. The choice is recorded in a comment of [feat(lanes): a late retry of a weight call never sets an older weight again](https://github.com/corekraft/kore/issues/8631#issuecomment-8040404941).
- Keys and versions last only until a restart. The contract and the refusal say
  so.

## Reason

- One key space is the smaller rule. A key that belongs to its caller needs an
  identity on each call. [feat(lanes): the authorizer returns the identity, and the audit entry records it as the caller](https://github.com/corekraft/kore/issues/8627)
  makes each key belong to its caller later.
- The key and the version sit with the weight entries, so the check and the
  write are one step, under one lock.
- Keeping the keys in memory is the step that can ship now. The durable store
  is a separate ticket, and it removes the limit.

## Consequences

- Until [feat(lanes): keep weights, audit entries and events in the database of Lanes](https://github.com/corekraft/kore/issues/8624)
  lands, a restart drops the keys and resets the versions to 0. A late call from
  before the restart can then set an older weight again. The flag
  `lanes-weights` stays off until that ticket lands. A measured run in a
  throwaway namespace of kore-local may give its own pod `lanes-weights` on;
  its log says that a restart drops the orders. The log also says that a restart
  drops the weight keys and versions. [The queue orders, their retry keys and their versions live in memory until a durable queue store holds them](0471-the-queue-orders-their-retry-keys-and-their-versions-live-in-memory-until-a-durable-queue-store-holds-them.md) also records this exception.
- A caller that sends a first weight for a product that GET /weights does not
  list sends version 0.
- The restart limit is written into the contract text and into the refusal,
  so a caller and an agent can read it.
