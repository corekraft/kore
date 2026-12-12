---
summary: The judge precheck refuses a full run that did not merge main
hypothesis: A full run that never merged main is refused by the judge precheck before it counts as a green run
expected-outcome: In enforce mode the merged-result item refuses a full run with no merge step and names the job, the step and the fix
measurement: The merged-result item on the real full runs of pull requests 5107 and 5109, read in audit mode
safety-pattern: feature-flagged
date: 2026-12-12
issue: 5101
---

# Idea 0226: The judge precheck refuses a full run with no merge step
