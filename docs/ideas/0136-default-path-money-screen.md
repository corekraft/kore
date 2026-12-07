---
summary: The default path holds a money brief, counter-arguments included, instead of taking its default on silence
hypothesis: Running the money screen on the default path, over the brief's text and its challengers' counter-arguments, holds the money briefs that a default would otherwise take, and the owner-routed decisions rise by those holds
expected-outcome: Owner-routed decisions rise over 14 days, and no revert follows a merged default hold
measurement: The flow report's owner-routed decision count over 14 days, with the revert rate after merge as the guard
safety-pattern: feature-flagged
date: 2026-12-07
kind: harness
hypothesis-metric: ownerRoutes.owner
hypothesis-direction: up
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3754
---

# Idea 0136: The default path holds money briefs, counter-arguments included

The default path takes a default on silence for a due two-way decision. Before this idea, the money screen ran on the advisor routes only, and it read the brief's text alone. A challenger's counter-argument that names money could not hold a default. The dated note of 2026-12-07 on [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) closes that gap behind `decision-default-money-screen`, which stays false in `local` until a recorded outcome.

The hypothesis is that the screen holds the money briefs a default would take, and that owner-routed decisions rise by those holds. The rise is the expected cost. The guard is the revert rate after merge, which must not rise.

Before the flag turns on, the replay of decision 8 in [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) runs again on the commit that holds the screened text. The replay is the proof that no money brief is defaulted. The flow report cannot measure that, so this idea does not use it as its metric.
