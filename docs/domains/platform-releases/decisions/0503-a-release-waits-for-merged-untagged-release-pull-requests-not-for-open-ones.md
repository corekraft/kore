---
status: accepted
summary: The release gate waits for the push runs of each merged release pull request that has no tag yet. It does not wait for an open release pull request, and it refuses a full page of 100 pull requests.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0503: A release waits for merged untagged release pull requests, not for open ones

Source: [ci(release): the release gate reads integration-kore, integration-harness and check of the push run](https://github.com/corekraft/kore/issues/9786)

Refines: [A release waits for the push runs of its own commit, not for a second run of the integration tests](0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md)

## Context

The release gate also waits for the push runs of each release pull request. An open release pull request has a test merge commit that GitHub makes. That commit has no push run. So a release never passes while a release pull request is open, and the gate fails at its time limit.

A merged release pull request that has no tag yet carries the label `autorelease: pending`. A tagged one does not carry that label. Its merge commit is on main, and it has push runs.

## Decision

- The gate reads the closed pull requests of the release branch of this repository, against main.
- The gate waits only for a merged pull request that carries the label `autorelease: pending`.
- The gate does not read an open pull request, and it does not check its merge commit.
- The gate does not check a merged pull request that lacks the label `autorelease: pending`.
- The gate reads one page of 100 pull requests. A full page ends the gate red at once, because the gate cannot read a merged untagged pull request on a later page.

## Consequences

- An open release pull request no longer blocks a release.
- A merged untagged release pull request still blocks a release until its push runs pass.
- When the list holds 100 closed release pull requests, every release refuses until the gate reads the next page. The list held 98 on 2027-01-01, so that limit is two releases away. This record does not change that. Reading the next page needs its own change.

## Ways back

Revert the change to `.github/scripts/wait-release-gate.sh` that this record adds. The gate then reads the open pull requests again, and a release waits for a test merge commit that has no push run.
