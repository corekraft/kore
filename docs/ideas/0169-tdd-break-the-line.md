---
summary: Clearer test instructions: break the guarded line, see the assertion fail, and name only what the test asserts
hypothesis: When the test-driven-development skill tells the writer to break the guarded line and see that test fail on its assertion, the writer does that check. It also tells the writer to name only what the test asserts. Then fewer tests prove less than their names say.
expected-outcome: Send-backs in the test-does-not-prove-claim family fall from 14 to 5 or fewer, and evidence-unproven findings fall over a window of the same length.
measurement: Replay 6 sent-back tasks of the family as evals with the old and the new skill text. Then read the family's send-backs and the evidence-unproven findings for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3999
---

# Idea 0169: The test skill makes each test fail by breaking the line it guards
