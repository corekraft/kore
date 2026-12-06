---
summary: A decision brief whose door is in doubt, which the owner does not keep, goes to the advisor and a second challenger on a different model, not to an owner wait
hypothesis: Routing a decision brief in doubt, which the owner does not keep, to the advisor with a second challenger on a different model stops those briefs waiting on the owner, without more reverted decisions
expected-outcome: Owner-routed decisions whose only reason is doubt fall over 14 days, and no merged doubt route is reverted
measurement: The flow report's owner-routed decision count over 14 days, counting briefs whose only reason is doubt, with the revert rate after merge as the guard
safety-pattern: feature-flagged
date: 2026-12-06
kind: harness
hypothesis-metric: ownerRoutes.owner
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3268
---

# Idea 0134: A brief in doubt the owner does not keep goes to the advisor and a second challenger
