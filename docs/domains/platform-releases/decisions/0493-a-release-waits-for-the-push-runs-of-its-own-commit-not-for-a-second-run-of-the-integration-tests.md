---
status: accepted
summary: The release gate waits for the push runs of integration-kore, integration-harness and check on its own commit. A red, skipped or cancelled job ends it red at once, and a missing or running job ends it red at the time limit.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0493: A release waits for the push runs of its own commit, not for a second run of the integration tests

Source: [ci(release): the release gate reads integration-kore, integration-harness and check of the push run](https://github.com/corekraft/kore/issues/9786)

Refines: [A timer on kore-vps applies the host layer and holds what the accept rule refuses](../../host-node/decisions/0245-a-timer-on-kore-vps-applies-the-host-layer-and-holds-what-the-accept-rule-refuses.md).

It also refines [A timer on kore-vps rolls out the platform from main](0247-a-timer-on-kore-vps-rolls-out-the-platform-from-main.md).

Refined by: [One release gate waits at a time, and only the newest commit waits behind it](0521-one-release-gate-waits-at-a-time-and-only-the-newest-commit-waits-behind-it.md). One gate runs at a time, and GitHub cancels the gate of an older commit that still waits.

## Context

A push to main runs `integration.yml`. `release.yaml` ran the integration tests a second time in its `integration` job. That took about 30 minutes of runner time per push, and GitHub Actions allows 20 jobs at once.

## Decision

- The job `release-gate` of `release.yaml` replaces the job `integration`.
- It waits for `integration-kore` and `integration-harness` of the push run of `integration.yml`, and for `check` of the push run of `check.yml`, on the same commit.
- A red, skipped or cancelled job ends the gate red at once.
- A job that is missing or still runs counts as waiting. At the time limit it ends the gate red.
- An unreadable GitHub answer counts as waiting, never as a pass.
- Polls are 180 seconds apart, because of the limit of 1,000 requests per hour.
- The time limit is 3,000 seconds.

## Consequences

- A push to main always runs both integration jobs (`range=false`).
- The commits before the last one of a merged batch have cancelled push runs. Their gate ends red, and the last commit decides.
- The host accept rule holds a range with a commit that is older than this change, because that commit has no `release-gate`. A session then applies the range by hand.
- When a session cancelled the push runs of a commit, the accept rule already holds that commit today, because its check run is not successful. This change adds no new hold for it.
