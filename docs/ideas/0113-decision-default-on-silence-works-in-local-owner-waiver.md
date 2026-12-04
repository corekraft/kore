---
summary: decision-default-on-silence works in local (owner waiver)
hypothesis: With decision-default-on-silence and decision-two-way-check on in local, decision default closes each due two-way decision on its recommended option after 24 hours of owner silence; with it off it only audits.
expected-outcome: decision default closes due two-way decisions and records decision.defaulted without the audit flag.
measurement: The owner waived the live run for decision-default-on-silence in local in https://github.com/corekraft/kore/issues/2276#issuecomment-7266857517; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-04
issue: 2276
parent: #2222
outcome: confirmed
---

# Idea 0113: decision-default-on-silence works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-default-on-silence
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2276#issuecomment-7266857517
- Recorded: 2026-12-04

The owner approved activating decision-default-on-silence in local on #2276 with the 24-hour default period; it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
