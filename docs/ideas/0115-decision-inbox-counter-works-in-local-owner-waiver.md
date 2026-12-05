---
summary: decision-inbox-counter works in local (owner waiver)
hypothesis: With decision-inbox-counter on in local, each decision inbox row shows the strongest counter-argument from the newest challenger verdict with its kind and link; with it off rows are unchanged.
expected-outcome: Every inbox row carries a counter-argument line or says no challenger verdict yet.
measurement: The owner waived the live run for decision-inbox-counter in local in https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-04
issue: 2276
parent: #2222
outcome: confirmed
---

# Idea 0115: decision-inbox-counter works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-inbox-counter
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548
- Recorded: 2026-12-04

The owner waived the live run for decision-inbox-counter in local on #2276; it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
