---
summary: Run F on kore-nonprod ran with portal-staged-install on
hypothesis: With portal-staged-install on, the portal components install in the correct stage after golden-path-delivery and before the sign-in platform.
expected-outcome: The portal components install with their dependencies satisfied, all Argo CD Applications show Synced and Healthy, and the first operator user can sign in.
measurement: Read the run F reads of owner-relay on issue 4955, head 1d6687b9e.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5665
---

# Idea 0315: Prove portal-staged-install on kore-nonprod with run F
