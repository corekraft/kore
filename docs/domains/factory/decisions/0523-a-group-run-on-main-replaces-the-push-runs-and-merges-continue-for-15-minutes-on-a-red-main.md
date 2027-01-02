---
status: accepted
summary: A group run tests the newest commit of main after 20 merges or 10 minutes, and merges continue for 15 minutes on a red main, after which only a repair or a revert merges.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0523: A group run on main replaces the push runs, and merges continue for 15 minutes on a red main

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [A merge waits while main is red, and only a rerun or a repair pull request clears the red state](0267-a-merge-waits-while-main-is-red-and-only-a-rerun-or-a-repair-pull-request-clears-the-red-state.md)

## Context

A push run of the check workflow tests one change on main. If that run fails, it makes main red. The refined record then stops every merge until a rerun or a repair clears the red state. The plan [Build five-minute merges](../../../../infra/plans/30-agent-factory.md) needs a merge in less than five minutes. That time cannot hold while a red main stops all merges.

A group run tests the whole suite once, on the newest commit of main. It covers each merge since the group run before it. One group run can replace many push runs.

## Decision

1. A group run tests the newest commit of main. It starts after 20 merges or after 10 minutes, whichever comes first.
2. A failed group run makes main red. The red state covers each commit of the failed group.
3. While main stays red, merges continue for 15 minutes. After 15 minutes, only a repair or a revert of a change merges.
4. With the flag `main-group-run` on, the group run replaces the push runs of main. A group run that is not green makes main red, as the refined record defines. A group run that is due and does not start also makes main red. Only a group run sets the red state of main.
5. The flag `main-group-run` turns this rule on. The flag is off. Until it is on, the refined record applies.

## Consequences

- A fault can stay on main for up to 15 minutes. The group run shows the fault. A repair or a revert removes it.
- A release needs a green group run on its exact commit. See [A release needs a green group run on its exact commit](../../platform-releases/decisions/0525-a-release-needs-a-green-group-run-on-its-exact-commit.md).
- The principle [Merging is safe](../../../../docs/principles/changes/merging-is-safe.md) changes with this record.
