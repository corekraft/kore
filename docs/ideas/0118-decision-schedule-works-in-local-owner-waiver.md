---
summary: decision-schedule works in local (owner waiver)
hypothesis: With decision-schedule on in local, the behaviour built in #3269 runs as “The delivery loop improves itself inside an owner charter” describes; with it off nothing changes.
expected-outcome: The behaviour of #3269 runs in local with decision-schedule on.
measurement: The owner waived the live run for decision-schedule in local in https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-05
issue: 3269
parent: #3268
outcome: confirmed
---

# Idea 0118: decision-schedule works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-schedule
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635
- Recorded: 2026-12-05

The owner waived the live run for decision-schedule in local on epic #3268; it is a harness-only flag with no cluster facet, and its unit and integration specs on main cover it.
