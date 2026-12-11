---
summary: pr-declaration-blocks works in local (live run)
hypothesis: With pr-declaration-blocks on, the pr-declaration job fails on a pull request body with no valid safety pattern line and passes on a body with one.
expected-outcome: A test pull request with the flag on fails the job with no declaration and passes after the body declares a valid pattern.
measurement: A live run on a draft test pull request with the flag on in its branch: GitHub Actions runs 48165710354 and 48165850920.
safety-pattern: feature-flagged
date: 2026-12-08
issue: https://github.com/corekraft/kore/issues/4025
outcome: confirmed
---

# Idea 0177: pr-declaration-blocks works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: pr-declaration-blocks
- Environment: local
- Build: 5cc8dcb22d4ed1f3984ddf4c9a61553a2453c880
- Wiring: pr-declaration-blocks off; features sha256:b1fbe4bd933841848fc9639b3fc49fbcf883f885f01083c4568a6ca9817660fb
- Path: .github/workflows/pr-declaration.yml runs harness judge declaration on the pull request body
- Evidence: https://github.com/corekraft/kore/actions/runs/48165710354 and https://github.com/corekraft/kore/actions/runs/48165850920 on [test: live run of pr-declaration-blocks (do not merge)](https://github.com/corekraft/kore/pull/4024)
- Recorded: 2026-12-08

With pr-declaration-blocks on in the branch's local overlay, the pr-declaration job failed on a body with no declaration and named the fix, then passed after the body declared feature-flagged.
