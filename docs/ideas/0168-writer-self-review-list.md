---
summary: A self-review list in writer.md for the faults a reviewer finds most: reruns, validation order, capped reads, time windows, one owner
hypothesis: When writer.md gives a short self-review list, the writer finds some logic and design faults before the reviewer does. It checks reruns after a partial failure, validation before a write, and capped or paged reads that fail closed. It also checks window and anchor times, and one owner per resource.
expected-outcome: Send-backs in the logic-or-design-defect family fall from 48 to 35 or fewer. In an eval replay of 10 of those tasks, a Haiku writer with the list finds at least 3 of the faults.
measurement: Replay 10 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3998
---

# Idea 0168: The writer works through a short self-review list for logic and design faults before it opens a pull request
