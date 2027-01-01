---
status: accepted
scope: domain
summary: Lanes keeps the admissions and their attempts in its database when the database exists, and forgets a released id 30 days after its release.
date: 2027-01-01
last-verified: 2027-01-01
---

# Admissions live in the database when the database exists, and a released id is forgotten after 30 days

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
- With no database, the admissions and their attempts live in memory, and a
  restart forgets them.
- The database store forgets a released id 30 days after its release. A held
  id is not forgotten.
- A call with the id of a released sandbox after those 30 days is a new
  admission of a new sandbox, with attempt 1.

## Reason

- The store keeps no record of a released id forever, so the admissions table
  stays bounded.
- Every agent sandbox ends at most 7 days after its start, and a caller sends
  an admission call only for a sandbox that it starts or holds. So 30 days
  after the release, no caller has a call for that sandbox, and no late call
  can arrive.
- The routes check `lanes-weights`, so the ledger can use the store without
  reading the flag. A flag that goes on after the start then keeps its
  admissions across a restart.

## Consequences

- With a database set, a restart keeps each held admission, each waiter and
  each attempt while the flag `lanes-weights` is on.
- With a database set, a released id is forgotten after 30 days, and a put
  with its id then starts a new admission.
- With no database set, a restart forgets every admission and every attempt,
  as main does.
- The flag `lanes-weights` stays off until its criteria in
  `apps/lanes/flags.yaml` hold.
