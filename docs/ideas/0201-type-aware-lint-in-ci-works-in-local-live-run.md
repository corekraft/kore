---
summary: type-aware-lint-in-ci works in local (live run)
hypothesis: With the flag on in local, CI runs the type-aware lint and a commit starts no tsgolint process.
expected-outcome: A check run with the flag on passes its lint step, and the commit hook runs no type-aware command.
measurement: Run check.yml on a draft pull request with the flag on, and watch the processes of one commit.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4493
---

# Idea 0201: type-aware-lint-in-ci works in local (live run)
