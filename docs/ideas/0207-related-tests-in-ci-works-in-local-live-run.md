---
summary: related-tests-in-ci works in local (live run)
hypothesis: With the related-tests-in-ci flag on in local, a commit of a source change starts no vitest process, and a failing related test still fails CI check.
expected-outcome: The commit hook prints the skip line and starts no vitest process with the flag on, and the proof draft's CI run fails on the named test.
measurement: Commit a source change with the flag on and watch its processes, repeat with the flag off as a control, and read the CI check run of a draft pull request with a failing related test.
safety-pattern: dark-launched
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4620
---

# Idea 0207: related-tests-in-ci works in local (live run)
