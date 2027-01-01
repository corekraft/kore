---
status: accepted
scope: domain
summary: Lanes keeps the admissions and their attempts in its database when the database exists, and a released id stays.
date: 2027-01-01
last-verified: 2027-01-01
---

# Admissions live in the database when the database exists, and a released id stays

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): the admissions survive a restart of Lanes](https://github.com/corekraft/kore/issues/8368)

## Context

[A late put or delete is refused by an attempt number, not by an expiry of the admission](0369-a-late-put-or-delete-is-refused-by-an-attempt-number-not-by-an-expiry-of-the-admission.md)
keeps the latest attempt of each sandbox id in memory, with no end, and its
limit lifts when the admissions live in a store that survives a restart.

A database holds the admissions and their attempts. The flag `lanes-weights`
holds the admission routes, not the choice of the store.

## Decision

- This record refines [A late put or delete is refused by an attempt number, not by an expiry of the admission](0369-a-late-put-or-delete-is-refused-by-an-attempt-number-not-by-an-expiry-of-the-admission.md).
  Lanes keeps the latest attempt of each sandbox id while the id exists.
- With a database, the admissions and their attempts live in the Lanes
  database, and a restart keeps them.
- The flag `lanes-weights` holds the routes, not the store. The routes check
  the flag, and the ledger always uses the store.
- The ledger loads the stored admissions at its first admit, answer or release, not when Lanes starts, so Lanes starts while the database is down, and with `lanes-weights` off it never reads the store.
- With no database, the admissions and their attempts live in memory, and a
  restart forgets them.
- A released row stays in the database. No timer deletes a row.
- A call with the id of a released sandbox and an attempt at or below its
  latest attempt is refused with the code attempt-stale. A call with a higher
  attempt starts a new admission.

## Reason

- Keeping data is safer. A released row keeps the latest attempt that Lanes
  saw, so a late put of an old attempt is refused by its attempt number, as
  [A late put or delete is refused by an attempt number, not by an expiry of the admission](0369-a-late-put-or-delete-is-refused-by-an-attempt-number-not-by-an-expiry-of-the-admission.md)
  says.
- No timer deletes a row, so no clock or sweep can remove the record of a
  released id and let a late old attempt hold capacity.
- The routes check `lanes-weights`, so the ledger can use the store without
  reading the flag. A flag that goes on after the start then keeps its
  admissions across a restart.

## Consequences

- With a database set, a restart keeps each held admission, each waiter, each
  attempt, and each released row while the flag `lanes-weights` is on.
- With a database set, a released id stays in the database. A put with its id
  and an old attempt is refused, and a put with a higher attempt starts a new
  admission.
- With no database set, a restart forgets every admission and every attempt,
  as main does.
- The flag `lanes-weights` stays off until its criteria in
  `apps/lanes/flags.yaml` hold.
