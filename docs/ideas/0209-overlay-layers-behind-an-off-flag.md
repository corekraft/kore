---
summary: With judge-overlay-layers on, the judge precheck matches feature-flagged for an overlay edit that only adds componentValues layers an off flag gates.
hypothesis: If the check reads an overlay edit that only adds gated layers, the judge sends back fewer true feature-flagged pull requests.
expected-outcome: The pattern-mismatch send-backs for each pull request head decrease, and the revert rate does not increase.
measurement: Compare the flow report value for the 14 days after judge-overlay-layers goes on with the 14 days before it. The revert rate is the guard. Only one case is known, so the result can be inconclusive.
safety-pattern: feature-flagged
date: 2026-12-10
kind: harness
hypothesis-metric: sendBackCategories.perPrHead.byCategory.pattern-mismatch
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/6646
outcome: confirmed
---

# Idea 0209: The feature-flagged check reads an overlay edit that only adds layers an off flag gates

## Why

The judge precheck refuses a true `feature-flagged` pull request when the diff edits an environment overlay. [The pull request that reloads Prometheus for the disk rules](https://github.com/corekraft/kore/pull/4458) shows the case. The work is [The pattern check reads declared flags when an overlay edit changes no feature value](https://github.com/corekraft/kore/issues/4462), and the rule is in [the decision record for the match](../domains/factory/decisions/0209-the-judge-precheck-matches-feature-flagged-to-code-that-reads-a-declared-off-flag.md#refinement-2026-12-10-an-overlay-edit-that-only-adds-gated-layers).

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: judge-overlay-layers
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/6645#issuecomment-7847920957
- Recorded: 2026-12-18

Owner-main order (delegated 2026-12-17) opens the 14-day window; the idea's proof is the flow comparison after it is on, so no earlier outcome can exist. Bound: only overlay edits that add componentValues layers gated by an off flag; prod-path render rule unchanged; guard: revert rate, any non-identical off-flag render turns it off.
