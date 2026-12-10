---
summary: A No flag line lets a first-install change merge after one live run
hypothesis: When the tools read a No flag line, a first-install change gets no send-back for a missing flag
expected-outcome: The rule-break send-backs for each pull request head decrease, and the revert rate does not increase
measurement: The flow report value for the 14 days after the last merge against the 14 days before it
safety-pattern: expand-contract
date: 2026-12-10
kind: harness
hypothesis-metric: sendBackCategories.perPrHead.byCategory.rule-break
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/4233
---

# Idea 0196: A No flag line lets a first-install change merge after one live run

## Why

A first-install change that no flag can hold had no rule that the tools read. The rule is in [A first-install change that no flag can hold proves itself on an empty target](../decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md).

## How the result is recorded

The 14-day window starts when [Tell the roles and the template how a No flag change proves itself](https://github.com/corekraft/kore/issues/4233) merges. After the window ends, run `node skills/bin/harness.mjs evaluate --idea <idea number> --changed-by-pr <number of that pull request>`. The case is rare, so the result can be inconclusive.
