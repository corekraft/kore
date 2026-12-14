---
summary: ledger-archive works in local (owner waiver)
hypothesis: With ledger-archive on in local, harness ledger archive runs a real archive as “The stage ledger archives tool events reversibly, behind an owner command” describes; with it off a real run is refused.
expected-outcome: A real harness ledger archive run is accepted in local with ledger-archive on.
measurement: The owner waived the live run for ledger-archive in local in https://github.com/corekraft/kore/pull/3384#issuecomment-7443898560; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-06
issue: 3471
parent: #3375
outcome: confirmed
---

# Idea 0132: ledger-archive works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: ledger-archive
- Environment: local
- Evidence: https://github.com/corekraft/kore/pull/3384#issuecomment-7443898560
- Recorded: 2026-12-06

The owner waived the live run for ledger-archive in local on #3384; it is a harness-only flag with no cluster facet, and its unit and integration specs on main cover it.
