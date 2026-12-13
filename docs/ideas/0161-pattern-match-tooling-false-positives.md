---
summary: The precheck path classifier stops reading harmless edits as behaviour
hypothesis: When pattern-match counts package.json test scripts, re-export-only files and spec-only helpers as no behaviour, a true no-behaviour-change declaration passes the precheck.
expected-outcome: The precheck-classifier-false-positive family, 5 send-backs, falls to 0, and no behaviour change gets through as a result.
measurement: Replay the classifier on the 5 send-back heads and on the 60 clean heads. Then count the pattern-match send-backs that the judge marks as wrong for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3991
---

# Idea 0161: pattern-match reads test scripts, re-export files and spec-only helpers as no behaviour
