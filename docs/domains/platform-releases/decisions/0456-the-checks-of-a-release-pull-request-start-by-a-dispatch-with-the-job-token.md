---
status: accepted
summary: After release-please writes the open release pull request, the job release-checks dispatches check and integration on its branch with the job token, so a dispatched run posts its check on the head and the release pull request gets its checks with no hand step.
date: 2026-12-28
last-verified: 2026-12-28
---

# The checks of a release pull request start by a dispatch with the job token

Refines: [A release pull request lands through the judge on a release content proof](../../factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md), which says that a release pull request has no required checks. It also gives no start for the checks of a release pull request.

## Status

Accepted on 2026-12-28 by owner-main, which gave its yes for the two limits under Decision.

## Context

release-please opens the release pull request with its own token. GitHub starts no `pull_request` run for a pull request that such a token opens, so its head gets no check. A person then started `check` and `integration` by hand. The ticket [release checks start by themselves](https://github.com/corekraft/kore/issues/6057) asks that no hand step remain.

`check.yml` had no `workflow_dispatch` trigger, so a dispatch never posted a check. The hook test that pinned this now asserts that a dispatch never posts a passing check on an ordinary branch.

## Decision

After release-please writes the open release pull request on `main`, the job `release-checks` of the release workflow:

1. takes the open release pull request on the release branch, and refuses when more than one is open;
2. cancels the queued and in-progress runs of `check.yml` and `integration.yml` on that branch whose head is not the head of the open release pull request;
3. dispatches `check.yml` and `integration.yml` on the branch, unless a dispatch of that workflow already runs on that head.

`check.yml` accepts `workflow_dispatch`. A dispatched run on a release branch diffs its head from the merge base with `main`, so the checks test the head itself, not the merge with `main`.

Two limits apply to a dispatch on any other branch:

1. `check.yml` runs on a dispatch only on `main` and on the release branch. On any other branch, some jobs end red at their first step, and each one names the branch. These are `fast`, `scan`, `changes`, `knowledge-base` and `check`. GitHub does not run a job that needs `changes`. A skipped job counts as passing. For this reason `check` runs the refusal as its own first step and ends red.
2. `integration.yml` on any other branch gives no range. It runs every job, as it did before this decision.

The job holds `actions: write` and reads the job token. It uses no secret and no key. A GitHub App token or a personal token would add a secret, so neither is used.

Why a dispatch now posts a check: a dispatched run reports its check on the commit it runs, and `check.yml` now accepts the dispatch on `main` and on the release branch. The release pull request therefore gets the same checks that a person used to start by hand. On an ordinary branch a dispatch of `check.yml` never posts a passing check.

## Consequences

- The release pull request has checks on its head from its own runs.
- A run that stopped early or failed on the same head does not start again. A person or owner-relay starts it again.
- The full run and the merge gate stay as they are.
- The job `release-checks` has its own concurrency group, so its runs queue and none is cancelled by a later job.
- The command `harness queue release-checks` stays as the fallback for the job `release-checks`. Use it only when that job did not start the checks of the open release pull request, and no check, scan or integration check exists on its head yet. Otherwise the command refuses.

## Ways back

Remove the job `release-checks` from the release workflow. Then `check.yml` and `integration.yml` run only on their own events, and a release pull request gets no checks from its own runs until a person starts them again.
