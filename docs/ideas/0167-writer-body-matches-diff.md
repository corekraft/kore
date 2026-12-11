---
summary: Clearer writer instructions: after the last push, check the pull request body against git diff and rewrite it
hypothesis: When writer.md tells the writer to read each body sentence against git diff origin/main...HEAD after the last push, the writer does that check. It also tells the writer to rewrite the body before it says done. Then fewer bodies misdescribe the change.
expected-outcome: Send-backs in the body-prose-misdescribes-change family fall from 15 to 5 or fewer. In an eval replay of 8 of those tasks, a Haiku writer with the new text avoids at least half of the faults.
measurement: Replay 8 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3997
---

# Idea 0167: The writer reads each sentence of the body against the final diff before it says done
