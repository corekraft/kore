---
summary: The owner keeps a decision brief only for money or the charter, and the factory decides the rest with a second challenger
hypothesis: Keeping only money and charter briefs with the owner cuts the decisions that wait for the owner, and no money brief goes to the factory
expected-outcome: The owner-routed decisions fall over 14 days, and no released brief is about money
measurement: The flow report's owner-routed decision count over 14 days, with the revert rate after merge as the guard, and a read of each released brief for money when the window ends
safety-pattern: feature-flagged
date: 2026-12-07
kind: harness
hypothesis-metric: ownerRoutes.owner
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3774
---

# Idea 0137: The owner keeps only money and charter briefs

Today the two advisor flags keep a brief with the owner for many reserved subjects that cost nothing, such as credentials, deletion and flag activation. The flag `decision-keep-money-only` narrows that to money and the charter. The rule is in the last dated note of [A no-default brief the owner does not keep goes to the advisor](../decisions/0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md).

The flag moves no brief alone. It acts only while `decision-charter-matcher` and at least one advisor flag are on. So the 14-day window starts when this flag and the first advisor flag are both on, and `harness evaluate` gets the pull request of the later activation as `--changed-by-pr`.

The two advisor flags move the same count. The [comparison of every past brief](https://github.com/corekraft/kore/issues/3754#issuecomment-7489280440) separates them: the owner's list goes from 102 to 110 with the two advisor flags, and to 58 when this flag is on too.

The revert rate cannot see a money brief that the factory decides. So a session that did not write this change reads each released brief when the window ends. One money brief refutes the idea.
