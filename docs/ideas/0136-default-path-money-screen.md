---
summary: The default path holds a money brief, counter-arguments included, instead of taking its default on silence
hypothesis: Running the money screen on the default path, over the brief's text and its challengers' counter-arguments, holds the money briefs that a default would otherwise take, and each hold is counted under the money-screen signal
expected-outcome: The money-screen holds rise from zero over 14 days, and the owner interrupts per week do not rise by more than those holds
measurement: The flow report's count of owner routes with the money-screen signal over 14 days, with the revert rate after merge as the guard, and the scorecard's owner interrupts per week as a second guard
safety-pattern: feature-flagged
date: 2026-12-07
kind: harness
hypothesis-metric: ownerRoutes.bySignal.money-screen
hypothesis-direction: up
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3754
---

# Idea 0136: The default path holds money briefs, counter-arguments included

The default path takes a default on silence for a due two-way decision. Before this idea, the money screen ran on the advisor routes only, and it read the brief's text alone. A challenger's counter-argument that names money could not hold a default. The flag `decision-default-money-screen` closes that gap. It stays false in `local` until a recorded outcome. The rule is in the last dated note of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md).

The hypothesis is that the screen holds the money briefs a default would take. The default path records each hold once, as a `decision.routed` event to the owner with the signal `money-screen`. Only the default path writes that signal, so no other idea moves this metric. With the screen off, the count is zero.

There are two guards:

- The revert rate after merge must not rise. The flow report gives it.
- The owner interrupts per week must not rise by more than the holds. The goal scorecard gives them, and it counts each held decision once. The flow report does not have this number, so a person or a session reads it from the scorecard when the window ends.

Some holds are not about money. Read each held brief when the window ends, and report how many of them name money.

The replay runs again before the flag turns on. It runs on the commit that holds the screened text. Decision 8 of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md) gives its rule. The replay is the proof that no money brief takes a default. The count of holds does not prove that.
