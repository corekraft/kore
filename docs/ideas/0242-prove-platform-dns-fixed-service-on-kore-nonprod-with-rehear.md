---
summary: Rehearsal 9 on kore-nonprod ran with platform-dns-fixed-service on and passed twice
hypothesis: With platform-dns-fixed-service on, platform apply converges on kore-nonprod and the pods are Ready.
expected-outcome: Both passes of the platform apply exit 0 and every pod runs or completes.
measurement: Read the run record of rehearsal 9 on kore-nonprod, head 3bfdd74c, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5410
---

# Idea 0242: Prove platform-dns-fixed-service on kore-nonprod with rehearsal 9
