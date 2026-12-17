---
summary: The nonprod step of observability-record-filter, merged as 6234, drops the delivery-probe and golden-path-example observability and keeps the undercurrent observability
hypothesis: With observability-record-filter on, the observability output of a record names only the environments its record lists.
expected-outcome: In nonprod the delivery-probe and golden-path-example dashboards and alert rules are gone, and the undercurrent dashboard and rule group are present and unchanged.
measurement: Read the Argo CD kore-config revision and the Grafana dashboard search in the owner's Chrome session after the nonprod sync, plus the cockpit as-of, recorded by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-17
issue: https://github.com/corekraft/kore/issues/6237
outcome: inconclusive
---

# Idea 0339: Prove observability-record-filter on kore-nonprod

## Outcome

- Result: inconclusive
- Kind: verification
- Source: live-run
- Flag: observability-record-filter
- Environment: nonprod
- Build: 23b525be9d7a558f407b5af6ae3273a3a30a0ccb
- Wiring: observability-record-filter on; features sha256:506f6ef8c0e17af678a345e4bf4d20e3bba3dd0fcc11781e07ae86adb025b280
- Path: tools/kore/src/config/service-registrations.ts
- Evidence: https://github.com/corekraft/kore/pull/6234 (merged 6402d4863; full run 50053363662 green on head 85813297f)
- Recorded: 2026-12-17

Merged render diff: six alert rules and two dashboard ConfigMaps of delivery-probe and golden-path-example leave nonprod, every undercurrent object is byte-identical; after the merge the nonprod cockpit is Up 2 of 2 and LIVE (as-of 2026-12-17T12:35:20Z). Limits: the applied Argo CD revision is not observable from outside the cluster (Argo CD and Grafana nonprod do not answer, also not in the owner Chrome), so the sync of 6402d4863 and the Grafana dashboards were not seen; whether the leaving alerts fired before is unknown (no Prometheus read path). Ticket for the revision reading: https://github.com/corekraft/kore/issues/6236
