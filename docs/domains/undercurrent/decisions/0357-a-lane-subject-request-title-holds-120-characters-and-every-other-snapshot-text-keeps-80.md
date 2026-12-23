---
status: accepted
scope: undercurrent
summary: The title of a lane subject request holds at most 120 characters, the one exception to the 80-character text limit of the cockpit snapshot; every other text field keeps its limit.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0357: A lane subject request title holds 120 characters, and every other snapshot text keeps its limit

Source: [Undercurrent Cockpit Plan, snapshot contract with plans and records](../../../../infra/plans/24-undercurrent-cockpit.md#step-1-snapshot-contract-with-plans-and-records)

Refines: [A cockpit subject has one opaque key that the BFF mints once, and its records are append-only](../../../decisions/0282-a-cockpit-subject-has-one-opaque-key-that-the-bff-mints-once-and-its-records-are-append-only.md)

## Context

[A cockpit subject has one opaque key that the BFF mints once, and its records are append-only](../../../decisions/0282-a-cockpit-subject-has-one-opaque-key-that-the-bff-mints-once-and-its-records-are-append-only.md) says that each text holds at most 80 characters. The lane subject body that Lanes pushes for each product holds one request per line of work. Its title says what the work does, and a title of 80 characters cuts many of them short. The ticket [feat(undercurrent): the registration API accepts a lane subject with five stations and request dots from Lanes](https://github.com/corekraft/kore/issues/7530) carries the agreed shape. The sender of the body and the receiver of it agreed on the ticket that a title holds at most 120 characters. Lanes cuts a longer title itself.

## Decision

- A request `title` in the lane subject body holds at most 120 characters. The layout of the body is in `apps/undercurrent/schema/lane-subject.schema.json`.
- The snapshot takes the same title in its optional list `laneSubjects`, with the same limit of 120 characters.
- Every other text field keeps its limit: 80 characters for a text field and for a request `link`, and 60 characters for a request `key`.
- No other field takes this exception. A new exception needs a new record.

## Consequences

- [A cockpit subject has one opaque key that the BFF mints once, and its records are append-only](../../../decisions/0282-a-cockpit-subject-has-one-opaque-key-that-the-bff-mints-once-and-its-records-are-append-only.md) stays in force for every field except the title of a lane subject request. This record refines it for that one title.
- The schema check and the BFF check of the lane subject refuse a title of 121 characters, and accept one of 120.
- A reader of the snapshot needs this record to know that a title may hold 120 characters.
