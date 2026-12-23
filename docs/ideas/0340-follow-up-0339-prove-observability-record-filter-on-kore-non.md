---
summary: Follow up on idea 0339 after a inconclusive outcome
hypothesis: After a inconclusive outcome on idea 0339, revisit: With observability-record-filter on, the observability output of a record names only the environments its record lists.
expected-outcome: In nonprod the delivery-probe and golden-path-example dashboards and alert rules are gone, and the undercurrent dashboard and rule group are present and unchanged.
measurement: Read the Argo CD kore-config revision and the Grafana dashboard search in the owner's Chrome session after the nonprod sync, plus the cockpit as-of, recorded by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-17
parent: 0339
issue: https://github.com/corekraft/kore/issues/8417
outcome: confirmed
---

# Idea 0340: Follow up: Prove observability-record-filter on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: observability-record-filter
- Environment: nonprod
- Build: 5c4cbaa0f59b23b8625c4dd736c76def2d590a61
- Wiring: observability-record-filter on; features sha256:6243992856b0a12e5c68a4004ea783b1d27687d8a31c6a3d910d65a994bd04d1
- Path: tools/kore/src/platform/helm-trailing-args.ts
- Evidence: https://github.com/corekraft/kore/issues/7656#issuecomment-7975984261
- Recorded: 2026-12-23

The owner's Mac session ran kore platform up on nonprod at commit 798bd1ca4 (release locks v0.84.0) on 2026-12-23, exit 0, and reported the reads. The Build line names the commit of this record, not of that run. The dashboards of delivery-probe and golden-path-example were there before the run and are gone after it, as ConfigMaps and in Grafana. The ConfigMap kore-service-rules holds only the 3 undercurrent rules, and the undercurrent dashboard is there. Limits: Grafana in nonprod loaded no alert rules, because nonprod has no alert address, so nobody saw Grafana drop a rule. The live content of the undercurrent objects was not compared before and after; a render of the two commits shows the undercurrent rule group unchanged. Nothing ran in prod.
