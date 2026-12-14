---
summary: loop-owner-stop works in local (owner waiver)
hypothesis: With loop-owner-stop on in local, the behaviour built in #3271 runs as “The delivery loop improves itself inside an owner charter” describes; with it off nothing changes.
expected-outcome: The behaviour of #3271 runs in local with loop-owner-stop on.
measurement: The owner waived the live run for loop-owner-stop in local in https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-05
issue: 3271
parent: #3268
outcome: confirmed
---

# Idea 0120: loop-owner-stop works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: loop-owner-stop
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635
- Recorded: 2026-12-05

The owner waived the live run for loop-owner-stop in local on epic #3268; it is a harness-only flag with no cluster facet, and its unit and integration specs on main cover it.
