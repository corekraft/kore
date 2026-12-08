---
summary: A scheduled read-only audit names merged pull requests with no principles-review verdict for the head, no safety pattern line or an invalid one
hypothesis: In the analysis, 10 of 60 clean merged pull requests broke a judge rule. The broken rules were: no principles-review verdict for the head, or a missing or invalid safety pattern line. A daily audit that lists each one shows where the judge or a manual merge lets a fault through.
expected-outcome: The audit lists each merged breach within one day, and the share of merged pull requests with a breach falls below 2 in 100.
measurement: Run the audit over the merged pull requests of each day for 28 days and count the breaches, with the rule each one broke.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3992
---

# Idea 0162: A daily audit lists the merged pull requests that broke a judge rule
