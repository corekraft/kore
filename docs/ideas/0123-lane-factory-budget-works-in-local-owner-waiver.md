---
summary: lane-factory-budget works in local (owner waiver)
hypothesis: With lane-factory-budget on in local, the behaviour built in #3274 runs as “The delivery loop improves itself inside an owner charter” describes; with it off nothing changes.
expected-outcome: The behaviour of #3274 runs in local with lane-factory-budget on.
measurement: The owner waived the live run for lane-factory-budget in local in https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-05
issue: 3274
parent: #3268
outcome: confirmed
---

# Idea 0123: lane-factory-budget works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: lane-factory-budget
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635
- Recorded: 2026-12-05

The owner waived the live run for lane-factory-budget in local on epic #3268; it is a harness-only flag with no cluster facet, and its unit and integration specs on main cover it.
