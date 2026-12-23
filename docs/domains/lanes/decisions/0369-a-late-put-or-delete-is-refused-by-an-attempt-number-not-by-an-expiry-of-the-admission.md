---
status: accepted
scope: domain
summary: A put and a delete of a sandbox id carry an attempt number. Lanes keeps the latest attempt for each id, also after the release, and refuses a late put or an older delete so that it holds no capacity. Lanes does not expire an admission by time.
date: 2026-12-23
last-verified: 2026-12-23
---

# A late put or delete is refused by an attempt number, not by an expiry of the admission

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): a late put after delete cannot hold node capacity without end](https://github.com/corekraft/kore/issues/8349)

## Context

Lanes admits an agent sandbox through a put of its id and releases it through
a delete of the same id. A put that arrives after the delete started a new
admission that nothing released, so it held node capacity until a restart. A
delayed delete of an older attempt could also release a newer admission of the
same id. The ticket names two fixes: an expiry of each admission, or an attempt
number in the put.

## Decision

- Each put and each delete carries an attempt, a whole number from 1 up. The
  attempt counts the tries of one sandbox id.
- Lanes keeps the latest attempt it saw for each id, also after the release.
- For a put with an older attempt, or with the attempt of a released id, Lanes
  answers with the code attempt-stale. The put holds no capacity.
- For a delete with an older attempt than the one held, Lanes changes nothing.
  Lanes records the attempt of a delete for an id that it has not seen, so Lanes
  refuses a late put of that attempt.
- A retry of a failed create sends the next attempt, and it starts.
- Lanes does not expire an admission by time.

This decision takes the attempt number over an expiry, for three reasons:

- An expiry needs a clock, a lease length and a sweep. The lease length sets
  how long a sandbox keeps its capacity. It is a cost and capacity choice.
  The owner would have to make that choice first.
- An expiry drops a sandbox from the capacity count while the sandbox still
  runs, unless every caller renews it. A renewal changes every caller.
- An attempt is one counter for each id. It needs no clock and no sweep, and it
  gives the same answer at any time.

## Consequences

- Every caller sends an attempt on each put and each delete. Lanes refuses a
  call without one with the code bad-request. The callers send it before the
  flag lanes-weights goes on.
- A caller that retries a failed create sends the next attempt. A retry with
  the same attempt gets the code attempt-stale.
- Lanes keeps the record of attempts in memory, one entry for each sandbox id.
  The record is lost when the process restarts, and it grows with the number of
  sandbox ids. A restart of the process erases the record.
  [feat(lanes): the admissions survive a restart of Lanes](https://github.com/corekraft/kore/issues/8368)
  persists the attempts with the admissions, so the record survives a restart.
