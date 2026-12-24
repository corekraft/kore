---
summary: Prove the observability-query-data flag on kore-nonprod, so its alerts and dashboards show data
hypothesis: Turning observability-query-data on in kore-nonprod gives Grafana its data sources and Prometheus the Kore rules, so the alerts and dashboards of kore-nonprod show data
expected-outcome: All ten checks pass on kore-nonprod ten minutes after platform up ends: Grafana has its three data sources, the five Kore alert rules load with no error, Prometheus scrapes both collector jobs, and a test alert reaches the kore-platform-email contact point
measurement: The ten checks of the 2026-12-26 proof run read Grafana and Prometheus on kore-nonprod after platform up at the v0.84.0 release locks; a FAIL in the first ten minutes is rerun once after one minute
safety-pattern: feature-flagged
date: 2026-12-24
issue: https://github.com/corekraft/kore/issues/9010
---

# Idea 0351: Prove observability-query-data on kore-nonprod
