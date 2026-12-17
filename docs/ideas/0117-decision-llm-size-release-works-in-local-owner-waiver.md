---
summary: decision-llm-size-release works in local (owner waiver)
hypothesis: With decision-llm-size-release on in local, the reserved matcher releases a question with an LLM size word and no credential word from the credentials category (“The reserved matcher releases an LLM size question with no credential word”); with it off the result is unchanged.
expected-outcome: LLM size questions with no credential word route to the advisor instead of the owner.
measurement: The owner waived the live run for decision-llm-size-release in local in https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-04
issue: 2276
parent: #2222
outcome: confirmed
---

# Idea 0117: decision-llm-size-release works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-llm-size-release
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2276#issuecomment-7401896548
- Recorded: 2026-12-04

The owner waived the live run for decision-llm-size-release in local on #2276; it is harness-only with no cluster facet, and its unit and integration specs on main cover it.
