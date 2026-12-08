---
summary: pr-declaration-blocks works in local (live run)
hypothesis: With pr-declaration-blocks on, the pr-declaration job fails on a pull request body with no valid safety pattern line and passes on a body with one.
expected-outcome: A test pull request with the flag on fails the job with no declaration and passes after the body declares a valid pattern.
measurement: A live run on a draft test pull request with the flag on in its branch: GitHub Actions runs 48165710354 and 48165850920.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4025
---

# Idea 0177: pr-declaration-blocks works in local (live run)
