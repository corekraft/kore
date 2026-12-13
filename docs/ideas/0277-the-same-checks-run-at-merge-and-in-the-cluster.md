---
summary: The policies that CI runs on rendered charts also run at admission, and the cluster refuses an app over its suborg quota at once
hypothesis: The policies that CI runs on rendered charts also run at admission. The cluster refuses an app over its suborg quota at once, with the cause, and does not leave it Pending. Then a change that passes CI does not fail later in the cluster, and a quota problem is clear at once.
expected-outcome: Admission refuses no change that passed CI. A deploy over quota gets an error that names the quota.
measurement: Count the admission refusals of changes that passed CI, with a target of zero. On kore-nonprod, deploy an app over its quota and check that the error names the quota.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5517
---

# Idea 0277: The same checks run at merge and in the cluster, and quota fails fast

## Context

Lane: tenancy-lead. It is near [Add policy tests over the rendered charts in CI check](https://github.com/corekraft/kore/issues/5413).
