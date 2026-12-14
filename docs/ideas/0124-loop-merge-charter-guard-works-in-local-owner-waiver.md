---
summary: loop-merge-charter-guard works in local (owner waiver)
hypothesis: With loop-merge-charter-guard on in local, the behaviour built in #3275 runs as “The delivery loop improves itself inside an owner charter” describes; with it off nothing changes.
expected-outcome: The behaviour of #3275 runs in local with loop-merge-charter-guard on.
measurement: The owner waived the live run for loop-merge-charter-guard in local in https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-05
issue: 3275
parent: #3268
outcome: confirmed
---

# Idea 0124: loop-merge-charter-guard works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: loop-merge-charter-guard
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635
- Recorded: 2026-12-05

The owner waived the live run for loop-merge-charter-guard in local on epic #3268; it is a harness-only flag with no cluster facet, and its unit and integration specs on main cover it.
