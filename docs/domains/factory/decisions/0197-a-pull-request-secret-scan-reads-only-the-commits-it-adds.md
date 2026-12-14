---
status: accepted
summary: A pull request's TruffleHog history scan reads only the commits between its merge base and its head; a push to main or a local run reads the history of the checked-out commit. No run reads every branch on origin, so one stale branch cannot fail another pull request.
date: 2026-11-28
last-verified: 2026-11-28
---

# ADR 0197: A pull request's secret scan reads only the commits it adds

Refines: [Security and quality scans](../../../decisions/0030-security-and-quality-scans.md), which made the TruffleHog
history pass read full git history.

## Context

`trufflehog git file://.` reads every ref in the clone, not only the commit that
is checked out. A writer branch left on origin therefore fails every open pull
request and main. On 2026-11-23 `issue-1841-bff-session` (JDBC fixtures) and then
`issue-1564-migration` (Postgres DSN fixtures) each turned the scan red, and the
only fix was deleting the branch (issue #1978).

A pull request's scan must still catch a secret that the pull request adds, and a
push to main must still scan main's full history.

## Decision

`mise run scan-secrets` runs its history pass through `tools/kore/scripts/secret-history.sh`:

- **A pull request** (check.yml passes `SCAN_PR_BASE_SHA` and `SCAN_PR_HEAD_SHA`
  from the event) scans `--branch <head> --since-commit <merge base>`. The merge
  base is excluded, so a commit already on the base is not read again; it was
  scanned when it landed.
- **Any other run** (a push to main, a local run) scans `--branch <HEAD>`, the full
  history of the checked-out commit.
- The two pull request ids must both be set or both absent. A half-set pair, or a
  head with no merge base with its base, stops the scan before trufflehog starts.
- The filesystem pass over tracked files is unchanged.

## Consequences

- A flagged commit that exists only on another branch never fails a pull request.
- A pull request that adds a flagged commit still fails its scan.
- A push to main scans main's full history.
- A local `mise run scan` reads the checked-out history, not every local branch. A
  flagged commit on another local branch is caught when that branch is checked
  out or opened as a pull request.
