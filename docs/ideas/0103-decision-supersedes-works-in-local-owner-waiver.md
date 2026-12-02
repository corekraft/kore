---
summary: decision-supersedes works in local (owner waiver)
hypothesis: With decision-supersedes on in local, harness decision post brief accepts --supersedes <n> naming an earlier shape:decision issue, files the new brief, and records decision.superseded with both issue numbers so flow ladder counts a default on the earlier decision as reverted once; with it off the command refuses --supersedes and files nothing.
expected-outcome: decision post brief --supersedes <n> files the brief and records decision.superseded with both issue numbers in the ledger.
measurement: The owner waived the live run for decision-supersedes in local in https://github.com/corekraft/kore/issues/2189#issuecomment-7311603412; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-01
issue: 2189
outcome: confirmed
---

# Idea 0103: decision-supersedes works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-supersedes
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2189#issuecomment-7311603412
- Recorded: 2026-12-01

The owner waived live verification for decision-supersedes in local ("Approve all", answering the lane's waiver asks on #2189, #2471 and #2472); it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
