---
summary: Clearer domain instructions: one owner, only this domain's rules, an accepted ADR cited, shared terms placed as the map says
hypothesis: docs/agents/domain.md tells the writer to check each charter claim and invariant against the context map before it edits a CHARTER.md. When it does, fewer charter changes conflict with the map.
expected-outcome: Send-backs in the domain-charter-findings family fall from 10 to 3 or fewer over a window of the same length.
measurement: Count the family's send-backs and the challenger findings on charter changes for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/4001
---

# Idea 0171: A writer checks each charter claim against the context map before it edits a charter
