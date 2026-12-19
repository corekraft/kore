---
summary: Prove kore-cockpit-mandates on kore-nonprod
hypothesis: Turning kore-cockpit-mandates on in kore-nonprod shows the mandates rows on the Undercurrent cockpit
expected-outcome: The nonprod cockpit shows the mandates rows, with no secret, token or email in them
measurement: A screenshot of the nonprod cockpit after sync, attached to the ticket feat(undercurrent) the cockpit shows one row for each mandate (https://github.com/corekraft/kore/issues/6994)
safety-pattern: feature-flagged
date: 2026-12-19
issue: 7074
outcome: confirmed
---

# Idea 0348: Prove kore-cockpit-mandates on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: kore-cockpit-mandates
- Environment: nonprod
- Evidence: https://github.com/corekraft/kore/issues/6994#issuecomment-7865444181
- Recorded: 2026-12-19

Owner-main waives the live run of kore-cockpit-mandates in kore-nonprod only. Nobody made a live run.
