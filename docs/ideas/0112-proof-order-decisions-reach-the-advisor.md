---
summary: Give the decision brief form a non-reserved category so proof-order questions reach the advisor
hypothesis: Giving the decision brief form a non-reserved category and keeping the reserved matcher off proof-order questions lets the advisor decide the proof order, proof ideas and tickets that a challenger routed two-way
expected-outcome: Over 14 days no proof-order brief with a two-way challenger verdict is routed to the owner, and decision make refuses none for naming a flag or destruction
measurement: ownerRoutes.owner and the bySignal split in the flow report, plus decision make refusals in the ledger, against the 2026-12-02 baseline: decision make refused #3135 and #3149, and #3138, #3139, #3141 and #3142 had to declare a reserved category
safety-pattern: feature-flagged
date: 2026-12-03
kind: harness
hypothesis-metric: ownerRoutes.owner
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: advisorQuality.overturned
issue: https://github.com/corekraft/kore/issues/3154
---

# Idea 0112: A proof-order decision with a two-way verdict reaches the advisor, not the owner
