---
summary: A decision brief that names no default goes to the advisor, not an owner wait, unless the owner keeps it by a hard limit or reserved matcher
hypothesis: Routing a decision brief that names no default to the advisor, unless the owner keeps it by the hard-limit or reserved matcher, stops those briefs waiting on the owner
expected-outcome: Owner-routed decision briefs fall over 14 days, with no revert of a merged advisor route
measurement: The flow report's owner-routed decision count over 14 days, with the revert rate after merge as the guard
safety-pattern: feature-flagged
date: 2026-12-06
kind: harness
hypothesis-metric: ownerRoutes.owner
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3469
---

# Idea 0133: A no-default brief the owner does not keep goes to the advisor

The owner keeps a brief that the money screen holds, on top of the hard-limit and reserved matchers. The screen is `decision/money-screen.ts`, and [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) decision 6 states its patterns and its fail-closed rules. It adds holds only.

The loop activates the flag in `local` only after the replay of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) decision 8 passes on the commit that holds the screen. The screen on its own must hold #2609, #3264, #3280, #3284, #3330, #3333, #3334 and #3336. Zero money briefs may remain unkept over every parsed brief. A session that did not write the screen reads each unkept brief in full.
