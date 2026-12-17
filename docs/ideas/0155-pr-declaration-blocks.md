---
summary: The pr-declaration workflow turns red on a missing or invalid safety pattern line, and skips release pull requests
hypothesis: Today the pr-declaration workflow has continue-on-error, so it is always green and never shows a bad declaration. When it fails on a missing or invalid declaration, the writer sees the fault on GitHub before the judge does.
expected-outcome: No pull request merges with a missing or invalid safety pattern line, and declaration send-backs fall to 0 in 28 days.
measurement: Count the merged pull requests whose body fails harness judge declaration. Also count the send-backs in the pattern-declaration-line-invalid family, for 28 days after the flag goes on. In the analysis, 2 of 60 clean pull requests merged with a bad declaration.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3985
---

# Idea 0155: The pr-declaration check fails on a bad declaration
