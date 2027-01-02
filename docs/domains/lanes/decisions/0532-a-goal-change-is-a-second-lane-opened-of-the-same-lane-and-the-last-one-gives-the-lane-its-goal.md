---
status: accepted
summary: A goal change stores a second lane-opened for the same lane, and the last lane-opened of a lane gives its goal; no new change kind is added.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0532: A goal change is a second lane-opened of the same lane, and the last one gives the lane its goal

Source: [`infra/plans/29-wayfinder.md` § 1. What we build](../../../../infra/plans/29-wayfinder.md#1-what-we-build)

Refines: [Wayfinder orders the accepted work, and the merge of each turn starts the next](../../../decisions/0516-wayfinder-orders-the-accepted-work-and-the-merge-of-each-turn-starts-the-next.md)

## Context

A lane locks its goal until the goal is complete. When the goal is complete, the lane takes the next goal. The change log has one kind for a lane opened, `lane-opened`, and every reader of the log already knows it. A new kind, such as `goal-changed`, would be clearer to read, but each reader of the kinds would have to learn it before it could show a lane.

## Decision

A goal change stores a second `lane-opened` for the same lane, with the new goal. The last `lane-opened` of a lane gives the lane's current goal. No new change kind is added.

## Consequences

- Every reader of `lane-opened` takes the last record of a lane, as the open lane list and the goal check do. A reader that keeps every record shows the lane twice.
- The change log has no record of a goal change apart from its second `lane-opened`. The lane's history is read from the order of its records.
- A goal change is refused while the lane's goal is open, and it needs the version that the caller read, so a late request cannot store over a newer goal.
