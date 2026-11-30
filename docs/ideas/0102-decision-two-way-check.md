---
summary: Behind decision-two-way-check, decision post records the check's two-way route beside each challenger verdict and resumes a half-posted verdict without posting twice.
hypothesis: Recording the route beside each verdict lets the two-way digest list every decision's route without reading comments by hand.
expected-outcome: Every verdict posted while the flag is on has a recorded route event, and a resumed post never posts twice.
measurement: harness ledger list --kind decision.route-checked against the verdicts posted while the flag is on.
safety-pattern: feature-flagged
date: 2026-11-30
issue: 2254
parent: #2222
outcome: confirmed
---

# Idea 0102: The decision two-way check records its route beside each verdict

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-two-way-check
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2254#issuecomment-7269685311
- Recorded: 2026-11-30

The owner waived the local run proof for decision-two-way-check on 2026-11-30 and asked for it to be activated.
