---
summary: Clearer writer instructions for errors that drop the cause, name no fix or advise a command that does not exist
hypothesis: When writer.md tells the writer to keep the cause in each new or changed message and to name a fix, fewer messages lack one. The writer also runs the advised command with the same options, to prove that it exists.
expected-outcome: Send-backs in the error-message-not-actionable family fall from 26 to 10 or fewer. In an eval replay of 10 of those tasks, a Haiku writer with the new text avoids at least half of the faults.
measurement: Replay 10 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3994
---

# Idea 0164: The writer makes each new error state its cause and a fix that works
