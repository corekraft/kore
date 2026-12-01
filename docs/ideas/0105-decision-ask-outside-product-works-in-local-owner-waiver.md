---
summary: decision-ask-outside-product works in local (owner waiver)
hypothesis: With decision-ask-outside-product on in local, decision ask refuses a brief issue with no counted outside-product verdict, posting nothing, and quotes the outside-product and in-product counter-arguments under the question for a brief with one; with it off the question posts as before.
expected-outcome: decision ask refuses a brief with no outside-product verdict, posting nothing, and quotes its counter-arguments under the question for a brief with one.
measurement: The owner waived the live run for decision-ask-outside-product in local in https://github.com/corekraft/kore/issues/2189#issuecomment-7311603412; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-01
issue: 2472
outcome: confirmed
---

# Idea 0105: decision-ask-outside-product works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-ask-outside-product
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2189#issuecomment-7311603412
- Recorded: 2026-12-01

The owner waived live verification for decision-ask-outside-product in local ("Approve all", answering the lane's waiver asks on #2189, #2471 and #2472); it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
