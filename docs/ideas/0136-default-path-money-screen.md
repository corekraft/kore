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

The default path takes a default on silence for a due two-way decision. Before this idea, the money screen ran on the advisor routes only, and it read the brief's text alone. A challenger's counter-argument that names money could not hold a default. The flag `decision-default-money-screen` closes that gap. It stays false in `local` until a recorded outcome. The rule is in the dated note on the default path of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md).

The hypothesis is that the screen holds the money briefs a default would take. The default path records each hold once, as a `decision.routed` event to the owner with the signal `money-screen`. Only the default path writes that signal, but three flags turn the screen on: `decision-default-money-screen`, `decision-no-default-advisor` and `decision-doubt-to-advisor`. So the two advisor flags also move this count. With all three off, the count is zero. The count is a secondary figure, because a screen that holds every brief also raises it.

There are two guards:

- The revert rate after merge must not rise. The flow report gives it.
- The owner interrupts per week must not rise by more than the holds. The goal scorecard gives them, and it counts each held decision once. The flow report does not have this number, so a person or a session reads it from the scorecard when the window ends.

Some holds are not about money. Read each held brief when the window ends, and report how many of them name money.

## Outcome evidence

The proof is a comparison over every past decision brief that parses. It decides each brief twice, once with the screen off and once with it on. It runs before any of the three flags turns on, and its result is recorded on [The default path does not screen a challenger's money point](https://github.com/corekraft/kore/issues/3754). The result is evidence on that issue. It is not the outcome of this idea: the idea stays without an outcome until `harness evaluate` judges it after the window. The 14-day window starts when the first of the three flags turns on, not when this change merges. So `harness evaluate` gets the pull request that turns that flag on as `--changed-by-pr`, and it does not run before the window ends. Before a flag turns on, its own verification record, in a separate idea, links to the result.

The comparison gives each past brief the same state in both runs: the charter matcher and the two-way check are on, the owner has not replied, the default date has passed, no round is carried from an earlier brief, and no hold label is set. It reads the verdict comments that the issue has now.

It passes when all of these hold:

- No brief moves to a default when the screen turns on.
- A session that did not write the screen reads each brief that still takes its default, in full. None of them is about money.
- The same session reads each newly held dated brief. At most three of them are not about money.

## Before the flag turns off

With the screen off, a held brief with a past date takes its default on the next run. So a person or a session adds the `paused` label to each held brief before the flag turns off. No revert of this change or of an activation merges before that step is done, and that includes an automatic revert.

## The owner's waiver

The owner waived the replay before activation for the two advisor flags. This comparison still runs for them, because it shows that no money brief takes a default.

The first run, on 2026-12-07, held 10 of the 19 dated briefs that would take their default. Most of those holds came from the word "cost" in a design trade-off. The limit of three was set after that run, so that run does not count as the proof. The owner approved a narrower "cost" rule in a comment on [A no-default brief the owner does not keep goes to the advisor](https://github.com/corekraft/kore/issues/3469#issuecomment-7488207680), and the next run uses it.
