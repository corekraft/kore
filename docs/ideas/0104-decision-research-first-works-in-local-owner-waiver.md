---
summary: decision-research-first works in local (owner waiver)
hypothesis: With decision-research-first on in local, decision post brief files only a brief posted by a researcher session with all five reversibility lines, and decision ask refuses a brief no researcher wrote or one missing a reversibility line, sending it back to the researcher; with it off neither check runs.
expected-outcome: decision post brief refuses a brief from a non-researcher session, and decision ask refuses a brief missing a reversibility line, each posting nothing.
measurement: The owner waived the live run for decision-research-first in local in https://github.com/corekraft/kore/issues/2189#issuecomment-7311603412; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-01
issue: 2471
outcome: confirmed
---

# Idea 0104: decision-research-first works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-research-first
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2189#issuecomment-7311603412
- Recorded: 2026-12-01

The owner waived live verification for decision-research-first in local ("Approve all", answering the lane's waiver asks on #2189, #2471 and #2472); it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
