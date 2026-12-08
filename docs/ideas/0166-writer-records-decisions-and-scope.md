---
summary: Clearer writer instructions: list each choice and each acceptance line before opening, record new choices, add and drop no scope
hypothesis: When writer.md tells the writer to list each choice it made and each acceptance line of the ticket before it opens the pull request. It also tells the writer to record a new or refined choice as an ADR. Then fewer changes go out with an unrecorded decision or a scope change.
expected-outcome: Send-backs in the decision-or-scope-not-recorded family fall from 17 to 5 or fewer. In an eval replay of 8 of those tasks, a Haiku writer with the new text avoids at least half of the faults.
measurement: Replay 8 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3996
---

# Idea 0166: The writer records each new decision as an ADR and keeps to the ticket scope
