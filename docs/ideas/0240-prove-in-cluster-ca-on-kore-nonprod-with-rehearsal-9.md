---
summary: Rehearsal 9 on kore-nonprod ran with in-cluster-ca on and passed twice
hypothesis: With in-cluster-ca on, platform apply converges on kore-nonprod and the pods are Ready.
expected-outcome: Both passes of the platform apply exit 0 and every pod runs or completes.
measurement: Read the run record of rehearsal 9 on kore-nonprod, head 3bfdd74c, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5406
---

# Idea 0240: Prove in-cluster-ca on kore-nonprod with rehearsal 9
