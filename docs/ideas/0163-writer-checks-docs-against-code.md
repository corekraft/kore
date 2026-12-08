---
summary: Clearer writer instructions for the largest send-back family: docs, help or ADR text that contradicts the code
hypothesis: When writer.md tells the writer to search the help text, guides, glossary and ADRs for each changed behaviour, fewer changes leave stale text. It also tells the writer to check each sentence against the code before it opens the pull request.
expected-outcome: Send-backs in the docs-or-help-contradict-code family fall from 40 to 20 or fewer over a window of the same length. In an eval replay of 10 of those tasks, a Haiku writer with the new text avoids at least half of the faults.
measurement: Replay 10 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3993
---

# Idea 0163: The writer checks each changed claim in docs and help text against the code
