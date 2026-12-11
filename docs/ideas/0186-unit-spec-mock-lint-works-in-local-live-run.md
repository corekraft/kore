---
summary: unit-spec-mock-lint works in local (live run)
hypothesis: With unit-spec-mock-lint on, harness pr check and CI check report a unit spec that leaves a behaving import real as an audit warning, and neither one fails.
expected-outcome: A test pull request with the flag on and a spec that imports withoutSender with no vi.mock gets the warning in pr check and in CI check, and CI check stays green.
measurement: A live run on a draft test pull request with the flag on in its branch: harness pr check on the main session, and GitHub Actions run 48197352723.
safety-pattern: feature-flagged
date: 2026-12-09
issue: https://github.com/corekraft/kore/issues/4052
outcome: confirmed
---

# Idea 0186: unit-spec-mock-lint works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: unit-spec-mock-lint
- Environment: local
- Build: f9a273554d06ec33ab070b73d3ab9ad7b6a2c63d
- Wiring: unit-spec-mock-lint off; features sha256:bfd07e488916b118da7103ce3925bed1d76b8d546247c6e24ba490d3a926cc52
- Path: harness pr check and the CI check step lint:unit-spec-mocks run the kore/unit-spec-mock rule on changed unit specs
- Evidence: https://github.com/corekraft/kore/actions/runs/48197352723 on [test: live run of unit-spec-mock-lint (do not merge)](https://github.com/corekraft/kore/pull/4051)
- Recorded: 2026-12-09

With unit-spec-mock-lint on in the branch's local overlay, harness pr check listed an audit item for the unmocked withoutSender import with its fix, and CI check showed the same warning and stayed green.
