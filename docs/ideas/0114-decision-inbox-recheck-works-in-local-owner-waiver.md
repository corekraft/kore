---
summary: decision-inbox-recheck works in local (owner waiver)
hypothesis: With decision-inbox-recheck on in local, decision inbox holds back a brief whose Resume state was checked against an older main and names its researcher; with it off every brief lists as before.
expected-outcome: decision inbox lists only briefs checked against main's head and names the held ones.
measurement: The owner waived the live run for decision-inbox-recheck in local in https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-04
issue: 2276
parent: #2222
outcome: confirmed
---

# Idea 0114: decision-inbox-recheck works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-inbox-recheck
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548
- Recorded: 2026-12-04

The owner waived the live run for decision-inbox-recheck in local on #2276; it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
