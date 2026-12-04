---
summary: decision-free-text-readback works in local (owner waiver)
hypothesis: With decision-free-text-readback on in local, decision answer spawns one researcher to read back an owner free-text reply that has no reading; with it off free text is reported as not handled yet.
expected-outcome: A free-text owner reply gets one researcher reading and closes a two-way decision on the option it names.
measurement: The owner waived the live run for decision-free-text-readback in local in https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-04
issue: 2276
parent: #2222
outcome: confirmed
---

# Idea 0116: decision-free-text-readback works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-free-text-readback
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548
- Recorded: 2026-12-04

The owner waived the live run for decision-free-text-readback in local on #2276; it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
