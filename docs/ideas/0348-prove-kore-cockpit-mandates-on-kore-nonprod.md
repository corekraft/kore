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

## Proof plan

1. After the flag is on in nonprod and the cockpit has synced, open the nonprod cockpit.
2. Take a screenshot of the mandates rows. Check that it shows no secret, token or email.
3. Attach the screenshot to the ticket named in the measurement line.
4. Compare the cockpit with the flag on against the cockpit with the flag off. Record any difference in the ticket.

## Way back

Set `kore-cockpit-mandates` back to `false` in `infra/environments/nonprod/environment.yaml`. The publisher then writes no mandates section.
