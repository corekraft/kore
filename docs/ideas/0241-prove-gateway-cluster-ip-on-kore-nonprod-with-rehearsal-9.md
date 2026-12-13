---
summary: Rehearsal 9 on kore-nonprod ran with gateway-cluster-ip on and passed twice
hypothesis: With gateway-cluster-ip on, platform apply converges on kore-nonprod and the pods are Ready.
expected-outcome: Both passes of the platform apply exit 0 and every pod runs or completes.
measurement: Read the run record of rehearsal 9 on kore-nonprod, head 3bfdd74c, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5408
---

# Idea 0241: Prove gateway-cluster-ip on kore-nonprod with rehearsal 9
