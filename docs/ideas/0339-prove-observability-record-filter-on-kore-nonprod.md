---
summary: The nonprod step of observability-record-filter, merged as 6234, drops the delivery-probe and golden-path-example observability and keeps the undercurrent observability
hypothesis: With observability-record-filter on, the observability output of a record names only the environments its record lists.
expected-outcome: In nonprod the delivery-probe and golden-path-example dashboards and alert rules are gone, and the undercurrent dashboard and rule group are present and unchanged.
measurement: Read the Argo CD kore-config revision and the Grafana dashboard search in the owner's Chrome session after the nonprod sync, plus the cockpit as-of, recorded by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-17
issue: https://github.com/corekraft/kore/issues/6237
---

# Idea 0339: Prove observability-record-filter on kore-nonprod
