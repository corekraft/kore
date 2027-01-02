---
status: accepted
summary: A release merges only after a green group run on its exact commit, and that group run replaces the push runs of the release.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0525: A release needs a green group run on its exact commit

Source: [`infra/plans/30-agent-factory.md` § Records](../../../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [A release waits for the push runs of its own commit, not for a second run of the integration tests](0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md)

## Context

A release waits for the push runs of its own commit, as the refined record states. A group run tests the whole suite on one commit. [A group run on main replaces the push runs, and merges continue for 15 minutes on a red main](../../factory/decisions/0523-a-group-run-on-main-replaces-the-push-runs-and-merges-continue-for-15-minutes-on-a-red-main.md) defines that group run. A release can then rest on that one run.

## Decision

1. A release merges only after a green group run on its exact commit.
2. A group run on any other commit does not count. A later green group run does not count either.
3. A red group run, or a group run that still runs, stops the release.
4. The flag `main-group-run` turns this rule on. The flag is off. Until it is on, the refined record applies.

## Consequences

- A release waits for one group run on its own commit. When the flag is on, the push runs of that commit do not count.
- A false result that a merge let through meets the group run before a release. The group run tests the commit in full.
- The principle [Merging is safe](../../../../docs/principles/changes/merging-is-safe.md) states this release rule.
