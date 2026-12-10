---
summary: type-aware-lint-in-ci works in local (live run)
hypothesis: With the flag on in local, CI runs the type-aware lint and a commit starts no tsgolint process.
expected-outcome: A check run with the flag on passes its lint step, and the commit hook runs no type-aware command.
measurement: Run check.yml on a draft pull request with the flag on, and watch the processes of one commit.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4493
outcome: confirmed
---

# Idea 0201: type-aware-lint-in-ci works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: type-aware-lint-in-ci
- Environment: local
- Build: 2f20b61a300412d353a90dcef2514e7a0cffca01
- Wiring: type-aware-lint-in-ci off; features sha256:961a809716bce7b88c93c912ca8986f91af25c0490b06c521d362114291772c5
- Path: tools/kore/lint-staged.config.js
- Evidence: https://github.com/corekraft/kore/actions/runs/48515842916 on https://github.com/corekraft/kore/pull/4488
- Recorded: 2026-12-10

Check run 48515842916 passed its three jobs (scan, fast, check) on head e1cb9db5 of the proof draft, with the flag on. The lint step ran the package lint scripts and reported no errors. With the flag on, the commit hook ran no type-aware command and started no tsgolint process. With the flag off, the same detector saw twenty type-aware commands and four tsgolint samples.

The commit-hook run was on the owner's Mac on 2026-12-10, on main commit 1748f8637 with three files staged. It started no cluster. Its injected inputs were the overlay line, set to true by hand and to false for the flag-off run; one rename in tools/kore/src/resolver/hostname-dns.ts; and one rename in tools/harness/src/kb/adr-status.ts. The same files then became commit e1cb9db5, which the check run built.
