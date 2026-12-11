---
summary: judge-upstream-gate enforced after its audit window
hypothesis: With judge-upstream-gate in enforce, a feature-flagged pull request whose only gate is a refusal on a flag off in every overlay passes the precheck without a send-back or an owner merge; in audit the verdict does not change.
expected-outcome: Send-backs per idea fall, and the audit window lists each would-pass with no false positive.
measurement: The flow report metric over 14 days after enforce, with the judge-upstream-gate audit findings over the same window.
safety-pattern: no-behaviour-change
date: 2026-12-08
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: rework.frictionPerIdea
issue: 2049
parent: #3183
---

# Idea 0142: The judge precheck passes a diff gated upstream by a refusal on a declared off flag

## Status, 2026-12-11

The rule `judge-upstream-gate` stays in audit. [The replay decision](https://github.com/corekraft/kore/issues/3954#issuecomment-7625774298) found 0 would-pass pull requests in 2206 commits of main. It stops the sample wiring. New pull requests probably cannot reach the sample of 10. Plan the work again only if the audit window counts 10 would-pass pull requests.
