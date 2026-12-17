---
summary: Judge send-back refuses a second send-back at an unchanged head. A stale bundle, a red main or a flaky budget is a hold, not a send-back.
hypothesis: When judge send-back refuses a second send-back at an unchanged head, the writer gets no repeat send-back. When the judge records a hold for a stale bundle, a red main or a flaky test budget, the writer gets no send-back for it. Such a fault is outside its change.
expected-outcome: Send-backs in the not-a-writer-defect family fall from 11 to 2 or fewer over a window of the same length.
measurement: Count the repeated send-backs at one head and the send-backs whose cause is outside the diff, for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3990
---

# Idea 0160: The judge does not send back an unchanged head again, and holds a change for causes outside the diff
