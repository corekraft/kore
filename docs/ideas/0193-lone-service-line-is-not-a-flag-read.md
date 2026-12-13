---
summary: The judge precheck does not count a lone service name line as a flag read in the feature-flagged check.
hypothesis: If the check does not count a lone service name line, the judge sends back fewer true feature-flagged pull requests.
expected-outcome: The pattern-mismatch send-backs for each pull request head decrease, and the revert rate does not increase.
measurement: Compare the flow report value for the 14 days after the merge with the 14 days before it. The revert rate is the guard. Only one case is known, so the result can be inconclusive.
safety-pattern: no-behaviour-change
date: 2026-12-09
kind: harness
hypothesis-metric: sendBackCategories.perPrHead.byCategory.pattern-mismatch
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3914
parent: #3956
---

# Idea 0193: The feature-flagged check does not read a lone service name line as a flag

## Why

The judge precheck read a lone service name line as a flag read. As a result, it could send back a true `feature-flagged` pull request.

This pull request removed that read:

- [fix(harness): do not read a lone service name line as a flag in the feature-flagged check](https://github.com/corekraft/kore/pull/4205)

The rule has no flag. Its pull request merged with `Safety pattern: none`. An idea record cannot hold `none`, so the field above shows the pattern of the pull request that wrote this record.

## How the result is recorded

The 14-day window ends on 2026-12-23 at 21:01 UTC. After that time, run `node skills/bin/harness.mjs evaluate --idea 0193 --changed-by-pr 4205`. This command records the outcome and closes the issue. Do not close the issue by hand.
