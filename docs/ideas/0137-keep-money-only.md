---
summary: The owner keeps a decision brief only for money or the charter, and the factory decides the rest with a second challenger
hypothesis: Keeping only money and charter briefs with the owner cuts the decisions that wait for the owner, and no money brief goes to the factory
expected-outcome: The decisions that the advisor makes rise over 14 days, and no released brief is about money
measurement: The flow report's count of advisor decisions over 14 days, with the overturned advisor decisions as the guard, and a read of each released brief for money when the window ends
safety-pattern: feature-flagged
date: 2026-12-07
kind: harness
hypothesis-metric: advisorQuality.made
hypothesis-direction: up
hypothesis-window: 14d
guard-metric: advisorQuality.overturned
issue: https://github.com/corekraft/kore/issues/3774
---

# Idea 0137: The owner keeps only money and charter briefs

Today the two advisor flags keep a brief with the owner for many reserved subjects that cost nothing, such as credentials, deletion and flag activation. The flag `decision-keep-money-only` narrows that to money and the charter. The rule is in the last dated note of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md).

The flag moves no brief alone. It acts only while `decision-charter-matcher` and at least one advisor flag are on. So the 14-day window starts when this flag and the first advisor flag are both on, and `harness evaluate` gets the pull request of the later activation as `--changed-by-pr`.

The metric is the count of decisions that the advisor makes. The owner-routed count cannot show this change, because a brief that waits as a one-way door writes no route event. The advisor count also stays flat when no session decides the released briefs, so it shows that fault too.

The two advisor flags move the same count. The [comparison of every past brief](https://github.com/corekraft/kore/issues/3754#issuecomment-7489280440) separates them: the owner's list goes from 102 to 110 with the two advisor flags, and to 58 when this flag is on too.

The overturned count cannot see a money brief that the factory decides. So a session that did not write this change reads each released brief when the window ends. One money brief refutes the idea.

**Note, 2026-12-08.** The owner [decided to turn on `decision-start-advisor` now](https://github.com/corekraft/kore/issues/3861#issuecomment-7516798612), before this window ends. [The decision schedule starts the advisor](0141-decision-schedule-starts-the-advisor.md) moves the same count. From that start, the count cannot show the effect of this idea alone. The read of each released brief decides the outcome. Do not record an outcome or revert the change from `harness evaluate` alone.
