---
summary: related-tests-in-ci works in local (live run)
hypothesis: With the related-tests-in-ci flag on in local, a commit of a source change starts no vitest process, and a failing related test still fails CI check.
expected-outcome: The commit hook prints the skip line and starts no vitest process with the flag on, and the proof draft's CI run fails on the named test.
measurement: Commit a source change with the flag on and watch its processes, repeat with the flag off as a control, and read the CI check run of a draft pull request with a failing related test.
safety-pattern: dark-launched
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4620
outcome: confirmed
---

# Idea 0207: related-tests-in-ci works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: related-tests-in-ci
- Environment: local
- Build: 30874d63c377776d0bc6f587412711bb0ce5ff4c
- Wiring: related-tests-in-ci off; features sha256:cdede76c4f5a3fa3ca4d4427c4a33be46443f00e37eaca37463d4fd03fd3993a
- Path: tools/kore/.husky/pre-commit
- Evidence: https://github.com/corekraft/kore/actions/runs/48602316945 on https://github.com/corekraft/kore/pull/4617
- Recorded: 2026-12-10

With the flag on, the commit hook printed the skip line and started no vitest process. With the flag off, the same detector saw vitest processes from the same change.

A failing related test failed the fast job of the proof draft on the named test "a name with no address record is absent". That red run is the expected result.

The commit hook runs were on the owner's Mac on 2026-12-10 and started no cluster. Each run used a scratch branch with a hand-set overlay line, one source change and no spec change.
