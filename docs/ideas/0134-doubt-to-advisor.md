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

The owner keeps a doubted brief that the money screen holds, through the same keep rule as a no-default brief (idea 0133). The screen is `decision/money-screen.ts`, and [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) decision 6 states its patterns and its fail-closed rules. It adds holds only.

The loop activates the flag in `local` only after the replay of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) decision 8 passes on the commit that holds the screen. The replay condition is the one of idea 0133. The screen on its own must hold #2609, #3264, #3280, #3284, #3330, #3333, #3334 and #3336. Zero money briefs may remain unkept over every parsed brief.
