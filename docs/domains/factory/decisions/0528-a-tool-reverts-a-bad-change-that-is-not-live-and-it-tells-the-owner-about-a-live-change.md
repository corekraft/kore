---
status: accepted
summary: A tool reverts a bad change that is not live, and a live change gets an open revert and a message to the owner.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0528: A tool reverts a bad change that is not live, and it tells the owner about a live change

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [owner-main decides each change to the live site, and the owner is not asked](../../platform-releases/decisions/0438-owner-main-decides-each-change-to-the-live-site-and-the-owner-is-not-asked.md)

## Context

A merge can put a bad change on main. A group run finds the fault, and main then stays red for at most 15 minutes. See [A group run on main replaces the push runs, and merges continue for 15 minutes on a red main](0523-a-group-run-on-main-replaces-the-push-runs-and-merges-continue-for-15-minutes-on-a-red-main.md). The plan step [automatic reverts](../../../../infra/plans/30-agent-factory.md#reverts-automatic-reverts) needs one rule for what the tool does next.

A live change reaches the users of production when it merges. A revert of such a change changes what users see. The owner must know about it.

This record changes one thing of the record that it refines: the owner, not owner-main, merges a live revert. The way back of a live change therefore waits for the owner. The reason is the plan's rule for a bad live change. A live change reaches the users of production when it merges. So its revert reaches them too. The tool sends the owner a message, and the owner merges that revert.

The refined record, [Merging is safe](../../../principles/changes/merging-is-safe.md) and [Agents have full autonomy, except for money](../../../principles/safety/agents-have-autonomy-except-for-money.md) say that owner-main decides each change to the live site. This record disagrees with them for a live revert only. The disagreement stands until a change edits them. The plan names changes to the two principles for other rules. It names none for the live-site sentence or for the refined record.

## Decision

1. A change is live when it touches the live site. The live site has two parts, as the refined record defines them:
   - A file of the live site is each file under `infra/environments/prod/`, `infra/services/` and `infra/charts/golden-path-workload/`.
   - A switch of the live site is a flag in the prod overlay or in `infra/environments/prod/flags/`.
   A change that the check cannot decide counts as live. A change of an app with its flag off is not live.
2. For a change that is not live, the tool opens a revert of the bad change and merges the revert.
3. For a live change, the tool opens a revert and does not merge it. The tool sends a message to the owner. A live change reaches the users of production, so the owner merges its revert. This is the one case where the owner decides a revert.
4. When the bad change is not clear, the tool reverts up to five changes of a red group together. A group that holds a live change follows rule 3, and the tool merges nothing from that group. The tool merges the revert of any other group. Then the tool merges each good change again, and tests each one alone.
5. These rules apply with the flag `main-auto-revert` on. Until the flag is on, the refined record applies: owner-main decides each change to the live site.

## Consequences

- A live fault stays on main until the owner merges the revert. This is the cost of the rule. It is the reason a live revert waits for the owner.
- A revert of a change that is not live is not a skip of a gate.
- [Only the owner accepts a weaker rule, a new right or a new secret, and only the owner stops, starts or skips a gate](0530-only-the-owner-accepts-a-weaker-rule-a-new-right-or-a-new-secret-and-only-the-owner-stops-starts-or-skips-a-gate.md)
- The principle [Merging is safe](../../../principles/changes/merging-is-safe.md) allows a short red main. This record sets the end of that time for a bad change.
