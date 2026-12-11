---
summary: The existing type-cast audit reports added casts but does not block; 5 send-backs were for added casts
hypothesis: When the type-cast audit moves to enforce on changed files, an added type cast fails at commit, before review.
expected-outcome: Send-backs in the type-cast-added family fall from 5 to 0, and the guard's override count stays at 0 for 28 days.
measurement: Read the type-cast rule's audit counts with harness hook retro-scan before the move, then count the family's send-backs and overrides for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/4006
---

# Idea 0176: Move the type-cast audit to enforce
