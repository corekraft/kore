---
status: accepted
summary: The hand-posted lanes take the 65536-byte cap of the snapshot before the lane subjects, and a lane subject turns grey after ninety minutes without a report.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0450: The hand-posted lanes take the byte cap before the lane subjects, and a lane subject turns grey after ninety minutes

Source: [Undercurrent Cockpit Plan, Lanes View](../../../../infra/plans/24-undercurrent-cockpit.md#step-11-lanes-view)

## Context

The snapshot answer holds at most 65,536 bytes, so that it stays under the 64 KiB that the browser reads. Two lists share that room. The hand-posted lanes are the list `lanes`. The lane subjects are the list `laneSubjects`, one for each product, which Lanes registers.

The hand-posted lanes are the rows that the screen already shows. A record is append-only, so no single hand-posted row can be deleted. The flag that hides all hand-posted rows goes off only when a real push shows the new lane subject fields. Until then the hand-posted rows stay on the screen, and a lane subject must not push them out. The record of the work is [feat(undercurrent): the snapshot and the screen show each lane subject that Lanes pushes](https://github.com/corekraft/kore/issues/8708).

A lane subject with no report for a long time must show grey. Otherwise the screen shows a product as current when its report is old. The limit of ninety minutes comes from the lanes lead, who sends the lane subjects. The acceptance criteria of [feat(undercurrent): the snapshot and the screen show each lane subject that Lanes pushes](https://github.com/corekraft/kore/issues/8708) record it.

## Decision

The hand-posted lanes are measured before the lane subjects. Each hand-posted lane that fits keeps its place. While the lane subjects flag is on, the room for the two lane subject fields stays free: `laneSubjects` as an empty list, and `laneSubjectsLeftOut` with the count of the subject list. The lane subjects take what is left. A hand-posted lane that does not fit is left out and counted in `lanesLeftOut`. A lane subject that does not fit is left out and counted in `laneSubjectsLeftOut`.

A lane subject is grey when its newest report is ninety minutes old or more, or when its observed time cannot be read. The hand-posted lanes use their own limit, and the page uses its own limit of thirty minutes. The lane subject does not use either.

## Consequences

The hand-posted lanes keep their room when lane subjects are added, so the rows that the screen shows today stay on it. The room is reserved for the worst case, so a hand-posted lane can be left out even when every lane subject would fit without the reserve. The count of left out lane subjects shows on the screen as one line, in the same words as the count of left out lanes.

A lane subject turns grey ninety minutes after its newest report, while a hand-posted lane turns silent after thirty minutes. A reader of the screen must not read the two limits as one. Changing either choice needs a new record.
