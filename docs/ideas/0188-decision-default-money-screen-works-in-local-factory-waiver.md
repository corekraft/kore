---
summary: decision-default-money-screen works in local (factory waiver)
hypothesis: With decision-default-money-screen on in local, decide default screens each brief for money; with it off nothing changes while the two advisor flags are on.
expected-outcome: The money screen of [decision-default-money-screen works in local (factory waiver)](https://github.com/corekraft/kore/issues/3754) runs in local with decision-default-money-screen on.
measurement: The factory waived the live run for decision-default-money-screen in local in https://github.com/corekraft/kore/issues/3754#issuecomment-7541657721; no live run was performed.
safety-pattern: feature-flagged
date: 2026-12-09
issue: 3754
outcome: confirmed
---

# Idea 0188: decision-default-money-screen works in local (factory waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-default-money-screen
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3754#issuecomment-7541657721
- Recorded: 2026-12-09

The factory waived the live run under [The owner keeps only money](../decisions/0222-the-owner-keeps-only-money.md) rule 3; the flag only turns screenOn on, which the two advisor flags already do in local, so it changes no outcome there; the specs default-money-screen-flag, default-screen, default-rule-money-text and decision-default-help pass (44 of 44); no live case exists; the rerun of the comparison on the merged main commit has not been done, and the replay stays unmeasured
