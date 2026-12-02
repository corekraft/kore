---
summary: review-delta works in local (owner waiver)
hypothesis: With review-delta on in local, harness review run briefs a re-review with the last verdict on another head and only the change since it, and records the start as a delta review; with it off the brief is unchanged.
expected-outcome: A re-review after a send-back gets the delta brief and posts a verdict for the current head.
measurement: The owner waived the live run for review-delta in local in https://github.com/corekraft/kore/issues/3018#issuecomment-7336312964; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-02
issue: https://github.com/corekraft/kore/issues/3034
outcome: confirmed
---

# Idea 0108: review-delta works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: review-delta
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3018#issuecomment-7336312964
- Recorded: 2026-12-02

The owner waived live verification for review-delta in local ("waive the proof now. then activate", 2026-12-01) so the re-review measurement on #3018 can start; it is harness-only with no cluster facet, and its unit specs on main cover it.
