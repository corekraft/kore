---
summary: An audit item names a branch-by-abstraction change whose new modules no existing file imports
hypothesis: When no file that exists at the base imports the new modules, the precheck adds an audit item for branch-by-abstraction. The judge and the writer then see the missing seam early.
expected-outcome: The audit item flags at least 3 of the 10 pattern-shape send-backs and 0 of 60 clean pull requests, as in the replay. Only after 28 days in audit does it move to enforce.
measurement: Count the audit item's findings and how the judge rules on each, for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3988
---

# Idea 0158: The precheck audits a branch-by-abstraction change that no existing file calls
