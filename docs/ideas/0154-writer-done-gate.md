---
summary: The session report refuses a writer's done outcome while harness pr check fails for the head, so no judge starts on a failing change.
hypothesis: When session report refuses a writer's done outcome while harness pr check fails for the head, the writer fixes the faults before the judge starts. The faults are the pattern, the CI, the review and the evidence items.
expected-outcome: Send-backs in the done-before-pr-check-green and pattern-declaration-line-invalid families fall from 52 to 10 or fewer over a window of the same length.
measurement: Read sendBacksPerMergedChange.current for 28 days after the flag goes on, and count the send-backs whose reason names a precheck item that harness pr check reports. The replay of the send-back friction analysis caught 22 of 52 with GitHub signals alone, before pattern-match.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3984
---

# Idea 0154: A writer cannot report done until harness pr check passes for its head
