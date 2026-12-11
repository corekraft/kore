---
summary: Clearer writer instructions: a passing pattern-match is not proof of no behaviour change
hypothesis: When writer.md says that a passing pattern-match is not proof, and lists the changes that are behaviour, the writer declares the correct pattern. Those changes are a new command or option, changed output, a refusal, an order, a grant or a gate verdict.
expected-outcome: Send-backs in the behaviour-change-past-path-classifier family fall from 17 to 5 or fewer. In an eval replay of 8 of those tasks, a Haiku writer with the new text declares the correct pattern at least 6 times.
measurement: Replay 8 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3995
---

# Idea 0165: The writer does not declare no-behaviour-change for a change that adds or changes behaviour
