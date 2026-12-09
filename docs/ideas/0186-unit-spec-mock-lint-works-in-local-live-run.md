---
summary: unit-spec-mock-lint works in local (live run)
hypothesis: With unit-spec-mock-lint on, harness pr check and CI check report a unit spec that leaves a behaving import real as an audit warning, and neither one fails.
expected-outcome: A test pull request with the flag on and a spec that imports withoutSender with no vi.mock gets the warning in pr check and in CI check, and CI check stays green.
measurement: A live run on a draft test pull request with the flag on in its branch: harness pr check on the main session, and GitHub Actions run 48197352723.
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4052
---

# Idea 0186: unit-spec-mock-lint works in local (live run)
