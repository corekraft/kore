---
summary: decision-brief-dedupe works in local (owner waiver)
hypothesis: With decision-brief-dedupe on in local, the behaviour built in #3273 runs as “The delivery loop improves itself inside an owner charter” describes; with it off nothing changes.
expected-outcome: The behaviour of #3273 runs in local with decision-brief-dedupe on.
measurement: The owner waived the live run for decision-brief-dedupe in local in https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-05
issue: 3273
parent: #3268
outcome: confirmed
---

# Idea 0122: decision-brief-dedupe works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-brief-dedupe
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3268#issuecomment-7430869635
- Recorded: 2026-12-05

The owner waived the live run for decision-brief-dedupe in local on epic #3268; it is a harness-only flag with no cluster facet, and its unit and integration specs on main cover it.
