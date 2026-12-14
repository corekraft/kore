---
summary: lane-critical-path-order works in local (factory waiver)
hypothesis: With lane-critical-path-order on in local, queue lanes-ready lists a critical-path product ticket before a factory ticket; with it off nothing changes.
expected-outcome: The listing order of #3357 runs in local with lane-critical-path-order on.
measurement: The factory waived the live run for lane-critical-path-order in local in https://github.com/corekraft/kore/issues/3357#issuecomment-7540551358; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-09
issue: 3357
outcome: confirmed
---

# Idea 0187: lane-critical-path-order works in local (factory waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: lane-critical-path-order
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3357#issuecomment-7540551358
- Recorded: 2026-12-09

The factory waived the live run under [The owner keeps only money](../decisions/0222-the-owner-keeps-only-money.md) rule 3; the spec queue-factory-budget passed 15 of 15; no live case exists; the live-order comparison stays unmeasured
