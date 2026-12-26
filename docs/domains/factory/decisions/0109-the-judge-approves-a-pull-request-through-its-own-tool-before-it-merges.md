---
status: accepted
summary: A judge approve command posts the approving review the ruleset requires, and the role guards allow it and no raw gh pr review.
date: 2026-11-14
last-verified: 2026-12-03
---

# ADR 0109: The judge approves a pull request through its own tool before it merges

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 6](../../../../infra/plans/11-agent-delivery-loop.md#step-6-orchestrator-and-concierge)

Refines: [Role tokens reach panes through a FIFO handoff](0096-role-tokens-reach-panes-through-a-fifo-handoff.md), [Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md)

## Context

[Containment comes from identities and a sandbox, not role guards](0091-containment-comes-from-identities-and-a-sandbox-not-role-guards.md) moves containment to identities and the `main` ruleset, and [Role tokens reach panes through a FIFO handoff](0096-role-tokens-reach-panes-through-a-fifo-handoff.md)
gives the judge its own token. The ruleset then requires one approval, but the
judge had no way to give one: `harness judge merge` only merges, and the role
guards refuse a raw review command for every role. Once the ruleset syncs, every
judge merge would be refused for want of an approval.

## Decision

`harness judge approve <pr>` is the judge's one review. It re-runs the precheck
and, only when it passes, posts an approving review with the pane's own `gh`
identity, never an overridden one. It refuses a head that moved since the
verdict, refuses a PR authored by the same login as the caller, and posts
nothing when the caller already approved that head. The role guards allow this
command for the judge alone; a raw review command stays blocked for every role.
The judge approves, then runs `judge merge`, which stays the only merge.

## Consequences

- The approval comes from the judge's identity after a passing precheck, so the
  ruleset's approval means the precheck passed at that head.
- The review command has no commit flag, so a push between the head check and
  the review is a narrow window. The ruleset's stale-review rule and the
  merge's `--match-head-commit` still refuse a head nobody verified. The
  ruleset's up-to-date rule is off; see [The main ruleset keeps the strict status check policy off, and the judge's merged-result check judges a head behind main](0417-the-main-ruleset-keeps-the-strict-status-check-policy-off-and-the-judge-merged-result-check-judges-a-head-behind-main.md).
- A writer and the judge must be different logins; the same login refuses.

## Refinement, 2026-11-28

A bump or revert pull request of an application record
([The platform bumps the app record and the judge merges it dark](../../app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md))
has no judge pane. The deterministic checklist of [The platform bumps the app record and the judge merges it dark](../../app-release/decisions/0172-the-platform-bumps-the-app-record-and-the-judge-merges-it-dark.md) is its approval: the
checklist is the verdict that the [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md)
merge tool reads, and that merge still runs through the merge tool, as the
`kore-judge` identity, when every item holds. A failed item leaves the pull
request open, with that item as a comment and in the owner digest. No agent
pane and no person is in that path. The owner decided this on 2026-11-20,
in the answers to the parked questions on
[#1485](https://github.com/corekraft/kore/issues/1485#issuecomment-7054603903).
Every other pull request keeps the judge path above, as [A deterministic merge tool merges on the principles review verdict](0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md) changes it.
The rule is in [App delivery answers revise the bump judge, app flag activation and the copy transport](../../../decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md).

## Refinement, 2026-12-10: an approval may carry across a clean merge of main

Behind the `verdict-carry` flag, which is off, a judge-signed approval given on
an earlier head counts for a later head when a merge of main alone left the
pull request's own change the same. The judge still approves through its own
tool, and a carried approval posts nothing new. A bare owner review does not
carry: it counts at its exact head only. The tests are in [The judge carries a verdict across a clean merge of main, read at merge time](0250-the-judge-carries-a-verdict-across-a-clean-merge-of-main-read-at-merge-time.md).
