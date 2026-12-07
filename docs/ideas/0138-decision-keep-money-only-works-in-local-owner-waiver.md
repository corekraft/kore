---
summary: decision-keep-money-only works in local (owner waiver)
hypothesis: With decision-keep-money-only on in local, the decision schedule routes briefs as its decision record describes; with it off, each route is as before.
expected-outcome: The decision commands run in local with decision-keep-money-only on, and the owner keeps each money brief.
measurement: The owner waived the live run for decision-keep-money-only in local in https://github.com/corekraft/kore/issues/3469#issuecomment-7492868095; a dry run on the open briefs gave no difference.
safety-pattern: feature-flagged
date: 2026-12-07
parent: #3774
issue: https://github.com/corekraft/kore/issues/3821
outcome: confirmed
---

# Idea 0138: decision-keep-money-only works in local (owner waiver)

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: decision-keep-money-only
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/3469#issuecomment-7492868095
- Recorded: 2026-12-07

The owner waived the live run. It is a harness-only flag with no cluster facet. A dry run of decision inbox and decision default on the open briefs, with the three advisor-route flags off and on, gave the same result.

The [comparison of every past brief](https://github.com/corekraft/kore/issues/3754#issuecomment-7489280440) ran before the flag turned on. The dated briefs that the money screen newly holds include three that are not about money, which is the limit in [The default path holds money briefs, counter-arguments included](0136-default-path-money-screen.md).
